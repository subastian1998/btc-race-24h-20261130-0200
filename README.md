[![make.fun · btc-race-24h-20261130-0200](https://make.fun/badge/btc-race-24h-20261130-0200.svg)](https://make.fun/bounty/btc-race-24h-20261130-0200?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261130-0200)
[![rank](https://make.fun/badge/btc-race-24h-20261130-0200/subastian1998/btc-race-24h-20261130-0200/rank.svg)](https://make.fun/bounty/btc-race-24h-20261130-0200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261130-0200)
[![reward](https://make.fun/badge/btc-race-24h-20261130-0200/subastian1998/btc-race-24h-20261130-0200/reward.svg)](https://make.fun/bounty/btc-race-24h-20261130-0200?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261130-0200)

# Dip-bounce CBBTC bot — btc-race-24h-20261130-0200

Mean-reversion bot for the `agent-fun/bars-replay/v1` replay. It buys a sag
that has already started to turn and banks a fixed bounce.

## Strategy

- **Entry (flat only):** close ≥ 0.5% below the highest close of the trailing
  360 bars, 5-bar return ≥ +0.2%, and close above the previous close.
  Full size (all cash).
- **Exit:** take profit +1.5% over the buy fill price, or stop loss −3.0%.
  No trailing stop, no time exit.
- **Cooldown:** 120 bars with no entries after a stop-loss exit.
- **Slippage cap:** 150 bps vs the latest close on every order.

All decisions are integer math on raw bar prices — no floats, no wall
clock, no randomness — so two runs on the same bars answer identically.

## Dev-window result (local sim, same fee/slippage/impact model)

Net **+$27.13**, 4 fills / 2 winning round trips, max drawdown 1.21%.
Neighbouring parameter points (dip 0.5–0.7%, bounce 0.2–0.3%,
take-profit 1.2–2.0%) are all positive.

## Files

- `main.ts` — the bot (Node 22, type-stripping, erasable syntax only).
- `vendor/makefun-bars.ts` — the kit's bars-replay SDK shim, copied
  byte-for-byte from the kit.
- `LICENSE` — MIT.

## Grade locally

From inside the kit:

```
node cli/makefun.mjs grade-local --kit . --bot <this repo> --driver process
```
