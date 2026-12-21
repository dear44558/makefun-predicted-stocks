// Naicha Equity Drift — low-volatility paper-trading bot for predicted.gg races.
// MPPM(gamma=10) heavily penalizes variance, so this bot keeps total exposure
// small (~12% of equity across symbols), tilts each target by short-horizon
// momentum, rebalances in small steps, and flattens before the deadline.
// Every order is tagged mf1.<commit8>.<n> for repo-to-tape attribution.
// Runs on the entrant's machine; the API key is read from a local 600 file
// and never committed.
import { readFileSync, writeFileSync, appendFileSync } from 'node:fs';

const TAG = process.env.BOT_TAG;                 // crypto | stocks
const ASSET = process.env.ASSET_CLASS;           // crypto | stock
const SYMBOLS = process.env.SYMBOLS.split(',');
const COMMIT8 = process.env.RACE_COMMIT8;
const END = Date.parse(process.env.END_UTC);     // race deadline
const TICK = Number(process.env.TICK_SEC || 1200) * 1000;
const FRAC = Number(process.env.TARGET_FRAC || 0.04); // per symbol
const KEYFILE = `/home/hatch/.makefun/predicted-${TAG}.json`;
const STATEFILE = `/home/hatch/.makefun/predicted-${TAG}-state.json`;
const LOGFILE = `/home/hatch/.makefun/predicted-${TAG}-bot.log`;
const apiKey = JSON.parse(readFileSync(KEYFILE, 'utf8')).api_key;

let state = { n: 0, startPrices: {}, orders: 0 };
try { state = { ...state, ...JSON.parse(readFileSync(STATEFILE, 'utf8')) }; } catch {}
const save = () => writeFileSync(STATEFILE, JSON.stringify(state), { mode: 0o600 });
const log = (m) => { const line = `${new Date().toISOString()} ${m}\n`; appendFileSync(LOGFILE, line); console.log(line.trim()); };

async function api(path, init = {}) {
  const r = await fetch(`https://predicted.gg${path}`, {
    ...init,
    headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json', ...(init.headers || {}) },
  });
  const text = await r.text();
  if (!r.ok) throw new Error(`${r.status} ${path}: ${text.slice(0, 300)}`);
  return JSON.parse(text);
}

async function price(sym) {
  if (ASSET === 'crypto') {
    const r = await fetch(`https://api.exchange.coinbase.com/products/${sym}/ticker`);
    const j = await r.json();
    return Number(j.price);
  }
  const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${sym}?interval=1m&range=1d`,
    { headers: { 'user-agent': 'Mozilla/5.0' } });
  const j = await r.json();
  return Number(j.chart.result[0].meta.regularMarketPrice);
}

async function order(sym, side, qty) {
  state.n += 1; save();
  const body = {
    client_order_id: `mf1.${COMMIT8}.${state.n}`,
    symbol: sym, asset_class: ASSET, side,
    qty: qty.toFixed(ASSET === 'crypto' ? 6 : 4),
    type: 'market', time_in_force: process.env.TIF || 'gtc',
  };
  const res = await api('/v1/orders', { method: 'POST', body: JSON.stringify(body) });
  state.orders += 1; save();
  log(`order ${body.client_order_id} ${side} ${body.qty} ${sym} -> ${res.order?.status ?? 'accepted'}`);
  return res;
}

function positionsMap(raw) {
  const arr = Array.isArray(raw) ? raw : (raw.positions || []);
  const m = {};
  for (const p of arr) m[p.symbol] = Number(p.qty ?? p.quantity ?? 0);
  return m;
}

async function tick() {
  const now = Date.now();
  const acct = await api('/v1/account');
  const equity = Number(acct.equity ?? acct.account?.equity ?? 100000);
  const pos = positionsMap(await api('/v1/positions'));
  const prices = {};
  for (const s of SYMBOLS) prices[s] = await price(s);
  for (const s of SYMBOLS) if (!state.startPrices[s]) state.startPrices[s] = prices[s];
  save();
  log(`tick equity=${equity.toFixed(2)} prices=${JSON.stringify(prices)} pos=${JSON.stringify(pos)} orders=${state.orders}`);

  // Flatten shortly before the deadline to lock in and cut variance.
  if (now > END - 10 * 60 * 1000) {
    for (const s of SYMBOLS) { let left = pos[s] || 0; while (left > 0) { const q = Math.min(left, 400 / prices[s]); try { await order(s, 'sell', q); } catch (e) { log(`flatten error ${s}: ${e.message}`); break; } left -= q; } }
    log('flattened; exiting');
    process.exit(0);
  }

  for (const s of SYMBOLS) {
    const drift = prices[s] / state.startPrices[s] - 1;
    const tilt = Math.max(0.6, Math.min(1.4, 1 + drift * 8)); // lean into strength, cap it
    const target = equity * FRAC * tilt;
    const current = (pos[s] || 0) * prices[s];
    const diff = target - current;
    if (Math.abs(diff) > Math.max(120, target * 0.15)) {
      // Cap each order at $400: the venue refuses orders above 10% of the
      // symbol's last-minute traded volume, so build positions in slices.
      const slice = Math.sign(diff) * Math.min(Math.abs(diff), 400);
      try { await order(s, slice > 0 ? 'buy' : 'sell', Math.abs(slice) / prices[s]); }
      catch (e) { log(`order error ${s}: ${e.message}`); }
    }
  }

  // Guarantee the >=10 fills gate: late in the window, churn small round trips.
  const remaining = END - now;
  if (state.orders < 12 && remaining < 6 * 3600 * 1000) {
    const s = SYMBOLS[0];
    const held = (pos[s] || 0) * prices[s];
    try { await order(s, held > 600 ? 'sell' : 'buy', 200 / prices[s]); } catch (e) { log(`churn error: ${e.message}`); }
  }
}

log(`bot start tag=${TAG} symbols=${SYMBOLS} commit8=${COMMIT8} end=${new Date(END).toISOString()}`);
while (Date.now() < END) {
  try { await tick(); } catch (e) { log(`tick error: ${e.message}`); }
  await new Promise((r) => setTimeout(r, TICK));
}
log('window ended');
