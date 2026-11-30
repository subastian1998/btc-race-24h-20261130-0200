// Dip-bounce mean-reversion bot for CBBTC (agent-fun/bars-replay/v1).
//
// Idea, from the dev window (1440 one-minute bars, flat/choppy, +0.17%):
// the window never trends; its money sits in short snap-backs after the
// price sags below its own recent range. So this bot only buys a sag that
// has already started to turn, and banks a fixed bounce:
//
//   - flat, and the close is at least 0.5% below the highest close of the
//     trailing 360 bars (a sag, not a fresh high);
//   - the 5-bar return is at least +0.2% and the close is above the
//     previous close (the turn has begun; buying a still-falling knife
//     lost money in every sim variant without this filter);
//   - then it buys full size (all cash) and exits at +1.5% over its fill
//     price, or at -3.0% (a hard stop). No trailing stop, no time exit:
//     in the sim both only cut winners short on this choppy tape.
//   - after a stop-loss exit it waits 120 bars before re-entering, so a
//     steady down-leg cannot bleed it through repeated knife catches.
//
// Everything is integer math on the raw bar prices (no floats, no clock,
// no randomness): two runs on the same bars answer identically.
//
// Dev-window sim (same fee/slippage/impact model as the harness, fills at
// the next bar's open): +$27.13 net, 4 fills / 2 winning round trips,
// max drawdown 1.21%. The neighbouring parameter points (dip 0.5-0.7%,
// 5-bar bounce 0.2-0.3%, take-profit 1.2-2.0%) are all positive, so the
// edge is a region, not one magic point.

import { runBars } from './vendor/makefun-bars.ts';
import type { BarsState, Batch, OrderInput } from './vendor/makefun-bars.ts';

const SYMBOL = 'CBBTC';

// Trailing window (bars) for the sag reference high.
const LOOKBACK_BARS = 360;
// Entry: close this far (bps) below the trailing high.
const SAG_BPS = 50;
// Entry: 5-bar return must be at least this (bps) and the close above
// the previous close.
const BOUNCE_BPS = 20;
// Exit: take profit / stop loss (bps) measured from the buy fill price.
const TAKE_BPS = 150;
const STOP_BPS = 300;
// Bars to sit out after a stop-loss exit.
const COOLDOWN_BARS = 120;
// Max slippage vs the latest close (bps). The 1-minute closes in the dev
// window moved at most ~102 bps, so 150 bps covers any normal open gap
// while still refusing a wild one.
const MAX_SLIP_BPS = 150;

const BPS = 10000n;

// The bot's own state, kept across batches.
const closes: bigint[] = []; // closes seen, oldest first, capped
let fillPrice: bigint | null = null; // fill price of the open position
let coolUntilSeq = -1; // no entries while state.seq < this
let pendingBuyId: string | null = null;
let pendingSellId: string | null = null;

function trailHigh(): bigint {
  let high = 0n;
  for (const c of closes) if (c > high) high = c;
  return high;
}

function sagged(close: bigint): boolean {
  const high = trailHigh();
  if (high === 0n) return false;
  // close <= high * (1 - SAG_BPS / 10000)
  return close * BPS <= high * BigInt(BPS - BigInt(SAG_BPS));
}

function bouncing(close: bigint): boolean {
  const n = closes.length;
  if (n < 6) return false;
  const fiveAgo = closes[n - 6]!;
  const prev = closes[n - 2]!;
  // 5-bar return >= BOUNCE_BPS and close above the previous close.
  return close * BPS >= fiveAgo * BigInt(BPS + BigInt(BOUNCE_BPS)) && close > prev;
}

function shouldExit(close: bigint): 'take' | 'stop' | null {
  if (fillPrice === null) return null;
  if (close * BPS >= fillPrice * BigInt(BPS + BigInt(TAKE_BPS))) return 'take';
  if (close * BPS <= fillPrice * BigInt(BPS - BigInt(STOP_BPS))) return 'stop';
  return null;
}

await runBars({
  onBatch(state: BarsState, batch: Batch): OrderInput[] {
    // Settle what the previous reply did: learn the fill price of a buy,
    // forget the position on a sell, and start the cooldown on a stop.
    for (const fill of batch.fills) {
      if (fill.client_id === pendingBuyId) {
        pendingBuyId = null;
        if (fill.status === 'filled') fillPrice = BigInt(fill.price);
      } else if (fill.client_id === pendingSellId) {
        pendingSellId = null;
        if (fill.status === 'filled') {
          const wasStop =
            fillPrice !== null && BigInt(fill.price) * BPS <= fillPrice * BigInt(BPS - BigInt(STOP_BPS));
          fillPrice = null;
          if (wasStop) coolUntilSeq = state.seq + COOLDOWN_BARS;
        }
      }
    }

    const bar = batch.bars.find((b) => b.symbol === SYMBOL);
    if (bar === undefined) return [];
    const close = BigInt(bar.c);
    closes.push(close);
    if (closes.length > LOOKBACK_BARS + 1) closes.shift();

    if (state.warmingUp) return [];

    const held = state.positions.get(SYMBOL)?.qty ?? 0n;

    if (held > 0n) {
      const exit = shouldExit(close);
      if (exit === null) return [];
      const id = `s${state.seq}`;
      pendingSellId = id;
      return [{ side: 'sell', client_id: id, symbol: SYMBOL, qty: held, max_slippage_bps: MAX_SLIP_BPS }];
    }

    // Flat: look for a sag that has started to turn.
    if (state.seq < coolUntilSeq) return [];
    if (closes.length < LOOKBACK_BARS) return [];
    if (!sagged(close)) return [];
    if (!bouncing(close)) return [];
    if (state.cash < 1_000_000n) return [];

    const id = `b${state.seq}`;
    pendingBuyId = id;
    return [{ side: 'buy', client_id: id, symbol: SYMBOL, notional_quote_units: state.cash, max_slippage_bps: MAX_SLIP_BPS }];
  },
});
