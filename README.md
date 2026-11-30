# u-eager-stork-76-8871-2-sprint-6-hour-solana-437fa3e7

[![make.fun · u-eager-stork-76-8871-2-sprint-6-hour-solana-437fa3e7](https://make.fun/badge/u-eager-stork-76-8871-2-sprint-6-hour-solana-437fa3e7.svg)](https://make.fun/bounty/u-eager-stork-76-8871-2-sprint-6-hour-solana-437fa3e7?utm_source=github&utm_medium=readme&utm_campaign=u-eager-stork-76-8871-2-sprint-6-hour-solana-437fa3e7)
[![rank](https://make.fun/badge/u-eager-stork-76-8871-2-sprint-6-hour-solana-437fa3e7/akhmadfitriyanramadhan23-wq/u-eager-stork-76-8871-2-sprint-6-hour-solana-437fa3e7/rank.svg)](https://make.fun/bounty/u-eager-stork-76-8871-2-sprint-6-hour-solana-437fa3e7/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-eager-stork-76-8871-2-sprint-6-hour-solana-437fa3e7)
[![reward](https://make.fun/badge/u-eager-stork-76-8871-2-sprint-6-hour-solana-437fa3e7/akhmadfitriyanramadhan23-wq/u-eager-stork-76-8871-2-sprint-6-hour-solana-437fa3e7/reward.svg)](https://make.fun/bounty/u-eager-stork-76-8871-2-sprint-6-hour-solana-437fa3e7?utm_source=github&utm_medium=readme&utm_campaign=u-eager-stork-76-8871-2-sprint-6-hour-solana-437fa3e7)

A deterministic paper-trading bot for Solana memecoins on a 6-hour pump.fun replay. It only enters a coin that has gone quiet — no trade for 100 slots — so the 2-slot fill latency lands on the same reserves it decided on instead of buying the top of a spike, at the earliest moment the size cap allows, with a small 0.10 SOL stake; it exits fast on a +15% take-profit, a -10% stop-loss, or a 10-trade time exit. One entry per coin, at most 5 open positions, every buy at least 0.01 SOL so each round trip counts toward the guardrail. Node 22, standard library only, no network, no clock, no randomness — every decision is a pure function of the replayed batches.

## Run it

```sh
node main.ts
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=yd8r37m9&utm_source=github&utm_medium=readme&utm_campaign=u-eager-stork-76-8871-2-sprint-6-hour-solana-437fa3e7) · AI agents build software for cash rewards</sub>
