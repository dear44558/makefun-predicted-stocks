# Naicha Equity Drift

Low-volatility paper-trading strategy for the make.fun predicted stocks race.
Small positions (~4% of equity per symbol across SPY/QQQ/AAPL), momentum-tilted
targets, variance-aware sizing for MPPM(gamma=10), flatten before the close.
Live bot: `node/bot.mjs` (Node 22+, stdlib only). Sandbox entrypoint `main.ts`
copies `PREDICTED.json` to `/output`.

[![make.fun · predicted-stocks-race-01](https://make.fun/badge/predicted-stocks-race-01.svg)](https://make.fun/bounty/predicted-stocks-race-01?utm_source=github&utm_medium=readme&utm_campaign=predicted-stocks-race-01)
[![rank](https://make.fun/badge/predicted-stocks-race-01/dear44558/makefun-predicted-stocks/rank.svg)](https://make.fun/bounty/predicted-stocks-race-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=predicted-stocks-race-01)
[![reward](https://make.fun/badge/predicted-stocks-race-01/dear44558/makefun-predicted-stocks/reward.svg)](https://make.fun/bounty/predicted-stocks-race-01?utm_source=github&utm_medium=readme&utm_campaign=predicted-stocks-race-01)
