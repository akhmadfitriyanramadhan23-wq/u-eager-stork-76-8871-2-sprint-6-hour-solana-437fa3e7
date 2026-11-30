// Early-entry quiet sniper for the 6-hour pump.fun replay.
//
// Idea (from the dev window's own shape, not from any single coin): a fresh
// memecoin's price usually peaks within its first ~20 trades and then fades,
// while only a few percent ever end far above where they started. The catch
// is the 2-slot fill latency: a buy decided on a pumping coin typically fills
// ~26% above the decision price (median on the dev window), so chasing a
// spike buys the top. This bot therefore only enters a coin that has gone
// quiet — no trade for 10 slots — so the fill lands on the same reserves it
// decided on, at the earliest moment the size cap allows (no momentum bar,
// just the first trade at which the cap reaches 0.01 SOL), with a small
// fixed stake. Exits are fast: take profit at +15%, stop-loss at -10%, or
// a time exit 10 trades after entry, whichever comes first. Buys use 10%
// slippage (a buy that ran away is rejected, not chased); sells use 100%
// slippage (an exit must fill, even in a crash).
//
// Every coin is decided at most once, positions are capped at 5, and every
// buy is at least 0.01 SOL so each round trip counts toward the guardrail
// (min 20 distinct mints). Deterministic: no clock, no environment, no
// randomness — every decision is a pure function of the replayed batches.
//
// Run by the grader as `node /bot/main.ts` (Node 22 strips the types).

import { LAMPORTS_PER_SOL, runBot, type BuyInput, type SellInput } from './vendor/makefun-bot.ts';

// --- strategy constants (all in plain units, tuned on the dev window) ---
const STAKE_LAMPORTS = LAMPORTS_PER_SOL / 10n; // 0.10 SOL per coin
const MIN_BUY_LAMPORTS = LAMPORTS_PER_SOL / 100n; // 0.01 SOL: guardrail round-trip floor
const MOMENTUM_NUM = 100n; // buy as soon as the size cap allows (+0%): earliest entry, before the spike
const MOMENTUM_DEN = 100n;
const MIN_TRADES_BEFORE_ENTRY = 3; // need at least 3 trades of history
const STOP_LOSS_NUM = -10n; // sell when mark value <= cost * 90 / 100
const STOP_LOSS_DEN = 100n;
const HOLD_TRADES = 10; // time exit: 10 trades after the entry decision
const TAKE_PROFIT_NUM = 15n; // sell when mark value >= cost * 115 / 100
const QUIET_SLOTS = 100; // enter only if the coin has not traded for this many slots:
// a quiet coin's fill lands at the latest reserves (no trade in the fill
// slot), so the buy does not pay the ~26% median 2-slot spike markup that
// hot coins charge. The fill price is then the decision price.
const BUY_SLIPPAGE_BPS = 1000; // 10% on buys: a buy that ran away is rejected, not chased
const SELL_SLIPPAGE_BPS = 10000; // 100% on sells: an exit must fill, even in a crash

/** Per-coin memory, keyed by mint. */
interface CoinMemory {
  /** Price (SOL per token, as a float ratio) at creation, or at first sight. */
  refPrice: number;
  /** Trades seen on the curve when the buy was decided; -1 when not bought. */
  entryTrades: number;
  /** True once a buy was decided for this coin (one entry per coin, ever). */
  decided: boolean;
}

const memory = new Map<string, CoinMemory>();

/** SOL per token from a curve's virtual reserves; 0 when unusable. */
function priceOf(virtualQuote: bigint, virtualToken: bigint): number {
  if (virtualToken <= 0n || virtualQuote <= 0n) return 0;
  return Number(virtualQuote) / Number(virtualToken);
}

await runBot({
  onBatch(state, batch) {
    const { caps } = state.hello;
    const tx = state.txFeeLamports();
    const orders: Array<BuyInput | SellInput> = [];

    // Register new coins. The reference price is NOT the creation price:
    // the first trades are almost always buys, so creation price sits below
    // the first traded price and a +15% bar against it fires on nearly every
    // coin. Instead the reference is the price of the coin's first trade,
    // frozen there; momentum is measured against what the market first paid.
    for (const e of batch.events) {
      if (e.event === 'CreateEvent') {
        if (memory.has(e.mint)) continue;
        memory.set(e.mint, { refPrice: 0, entryTrades: -1, decided: false });
        continue;
      }
      if (e.event !== 'TradeEvent') continue;
      const mem = memory.get(e.mint);
      const curve = state.curves.get(e.mint);
      if (curve === undefined) continue;
      if (mem === undefined) {
        const p = priceOf(curve.virtual_quote_reserves, curve.virtual_token_reserves);
        if (p > 0) memory.set(e.mint, { refPrice: p, entryTrades: -1, decided: false });
      } else if (mem.refPrice === 0) {
        const p = priceOf(curve.virtual_quote_reserves, curve.virtual_token_reserves);
        if (p > 0) mem.refPrice = p;
      }
    }

    // --- exits first: stop-loss and time exit on every held position ---
    let free = state.freeCashLamports();
    for (const [mint, holding] of state.positions) {
      const curve = state.curves.get(mint);
      const mem = memory.get(mint);
      if (curve === undefined || curve.complete) continue;
      const mark = priceOf(curve.virtual_quote_reserves, curve.virtual_token_reserves);
      if (mark <= 0) continue;
      const value = BigInt(Math.floor(Number(holding.token_amount) * mark));
      const cost = holding.cost_lamports;
      // Return in hundredths of a percent, integer math: retBps = (value - cost) * 10000 / cost.
      const retBps = cost > 0n ? Number(((value - cost) * 10000n) / cost) : 0;
      const heldTrades = mem !== undefined && mem.entryTrades >= 0 ? curve.trades - mem.entryTrades : 0;
      const stopLoss = retBps <= Number(STOP_LOSS_NUM * 100n) / Number(STOP_LOSS_DEN);
      const takeProfit = retBps >= Number(TAKE_PROFIT_NUM * 100n) / Number(STOP_LOSS_DEN);
      const timedOut = heldTrades >= HOLD_TRADES;
      if (stopLoss || takeProfit || timedOut) {
        if (orders.length >= caps.max_orders_per_batch) break;
        orders.push({ side: 'sell', mint, token_amount: holding.token_amount, max_slippage_bps: SELL_SLIPPAGE_BPS });
      }
    }

    // --- entries: scan every known coin, not just this batch's events ---
    // A quiet coin trades in no batch, so it would never be considered if we
    // only looked at the batch's events. Iteration order is first-seen order
    // (Map insertion order), which is deterministic.
    // Sells in this reply free no slot (positions still count until filled),
    // so count only buys against the remaining slots.
    let slots = caps.max_open_positions - state.committedPositionCount();
    for (const mint of memory.keys()) {
      if (slots <= 0 || orders.length >= caps.max_orders_per_batch) break;
      const mem = memory.get(mint);
      if (mem === undefined || mem.decided) continue;
      if (state.positions.has(mint)) continue;
      const curve = state.curves.get(mint);
      if (curve === undefined || curve.complete) continue;
      if (curve.trades < MIN_TRADES_BEFORE_ENTRY) continue;
      // Quiet-entry filter: only buy a coin that has not traded recently, so
      // the fill (2 slots later) lands on the same reserves we decided on.
      if (state.slot - curve.reserves_slot < QUIET_SLOTS) continue;
      // First sight through a trade (no CreateEvent delivered): use this price as ref.
      const mark = priceOf(curve.virtual_quote_reserves, curve.virtual_token_reserves);
      if (mark <= 0 || mem.refPrice <= 0) continue;
      const threshold = (mem.refPrice * Number(MOMENTUM_NUM)) / Number(MOMENTUM_DEN);
      if (mark < threshold) continue;
      const cap = state.maxBuyLamports(mint);
      if (cap < MIN_BUY_LAMPORTS) continue;
      const amount = cap < STAKE_LAMPORTS ? cap : STAKE_LAMPORTS;
      if (free < amount + tx) continue;
      orders.push({ side: 'buy', mint, quote_lamports: amount, max_slippage_bps: BUY_SLIPPAGE_BPS });
      mem.decided = true;
      mem.entryTrades = curve.trades;
      free -= amount + tx;
      slots -= 1;
    }
    return orders;
  },
});
