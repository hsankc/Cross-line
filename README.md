<p align="center">
  <img src="docs/images/banner.png" alt="Crossline: how many vehicles cross the line? Bet on it live." width="100%">
</p>

<h3 align="center">A prediction market on real-world counts: live odds, open data, bets from a link, and agents with on-chain budgets.</h3>

<p align="center">
  <img src="https://img.shields.io/badge/Solana-devnet-9945FF?logo=solana&logoColor=white" alt="Solana devnet">
  <img src="https://img.shields.io/badge/Anchor-1.2.2-1f6feb" alt="Anchor 1.2.2">
  <img src="https://img.shields.io/badge/LiteSVM-13_tests-2ea44f" alt="13 LiteSVM tests">
  <img src="https://img.shields.io/badge/Solana_Actions-Blinks-14F195" alt="Solana Actions and Blinks">
  <img src="https://img.shields.io/badge/license-MIT-lightgrey" alt="MIT license">
  <img src="https://img.shields.io/badge/DEMO-test_SOL_only-red" alt="Demo, test SOL only">
</p>

<p align="center">
  <b><a href="https://hsankc.github.io/Cross-line/">▶ Play now</a></b> ·
  <a href="#what-is-new-in-this-hackathon">What is new</a> ·
  <a href="#market-design">Market design</a> ·
  <a href="#the-program">Program</a> ·
  <a href="#proof-on-devnet">Proof on devnet</a> ·
  <a href="#run-it">Run it</a>
</p>

---

**Crossline** is a parimutuel prediction market on things that can be counted in the real world. Today the event is traffic: a public camera shows a road with a gold line, and every round asks how many vehicles will cross it in the next 30 seconds: **Under**, **Range** or **Over**. Stakes sit in a Solana program. A computer-vision oracle counts the vehicles and writes the count and a hash of its evidence on-chain. The program then picks the winner and pays every bet in batches, with no claim step.

A round takes about 80 seconds, so a market opens, prices, resolves and pays out more than 40 times an hour. That makes it a good test bed for market mechanics. You can watch the odds move, check the oracle against its own history, and let a bot trade with a budget it cannot exceed.

> **DEMO.** Runs on Solana devnet with test SOL only. It is not a gambling service and takes no real money.

<table>
  <tr>
    <td width="50%"><img src="docs/images/v2-landing.jpg" alt="Home page: the live round, wide, with the gold counting line and the three pools"></td>
    <td width="50%"><img src="docs/images/v2-live.jpg" alt="Live round: the camera, the countdown, live odds per side and the bet feed with demo bots tagged"></td>
  </tr>
  <tr>
    <td align="center"><sub>Home: the round that is open now</sub></td>
    <td align="center"><sub>Live round: odds per side, price protection, bet feed</sub></td>
  </tr>
</table>

## Who it is for

- **Players** who like a short market they can watch resolve. A round opens, prices, counts and pays in about a minute. Prices come from the other players, not from a house.
- **Camera hosts.** Anyone with a public road camera can register it and earns 20% of the fee of every round it runs. The program pays the host; hosts cannot bet on their own camera.
- **Builders and agent authors.** Every market is public JSON and every bet is a program call. A post can carry a bet (Blink), and a bot can trade with a budget the program caps.
- **People who need traffic counts.** Every round leaves a count with its evidence. Over many rounds that becomes a verified traffic dataset (roadmap).

**Status on 8 December.** The program, the Blink, the agent, the open data and the faucet run on devnet around the clock from the operator's machine. Rounds use the replay show: recorded clips counted offline, labelled DEMO on screen. The 18 live cameras of the first version (live counting with YOLOX) need more bandwidth than the operator's connection has; they return when the oracle moves to a server.

## What is new in this hackathon

Crossline was first built at the **Dev3pack Solana hackathon (27–29 November 2026)**, in [hsankc/traffic-bet](https://github.com/hsankc/traffic-bet). This repository starts with one import commit of that code ([`30f6a61`](https://github.com/hsankc/Cross-line/commit/30f6a61)). **Everything after that commit was built for the Solana Perps and Prediction Markets hackathon, on 7–8 December 2026.**

| Built during this hackathon | Already built at Dev3pack |
| --- | --- |
| **A new program, `crossline`**, rewritten from scratch with a new program ID: batch payouts, round closing with rent refund, price protection (`min_payout`), adding to a position, agent allowances and richer events. 13 new LiteSVM tests. | The first program, `traffic_bet`: escrow, three-way rounds, settlement, voids, expiry, fee split, payouts one bet at a time. |
| **A. Bet from a link (Solana Actions / Blinks).** A Cloudflare Worker serves the current round as an Action, so a post on X or a Telegram message can place a bet. | Web app with wallet bets. |
| **B. Live odds and price protection.** Each side shows its implied probability and payout multiplier. Your quote uses the same integer math as the program, and the program rejects the bet if the pool moved against you. | Multiplier estimate in the UI, not enforced. |
| **C. Open market data.** Every resolved market is published as `market/history.json`. The 1,087 Dev3pack rounds were read back from devnet into the same format. A `/stats` page shows calibration (market probability vs. what happened), outcome mix, per-camera counts and what the data taught us. A JSON API serves the live market. | Per-round evidence files and proof pages. |
| **D. Agents with on-chain budgets.** An owner funds an `Allowance` for an agent key, with a per-bet cap and an expiry, from the CLI or the `/agents` page. The agent trades with a value model built on the open data and backtested on the archive. Winnings always go to the owner. | No agents. |
| **Play in 30 seconds.** Every connected wallet sees a "Get 0.2 test SOL" button under the header and can use it once a day, even if it already holds SOL: the worker sends it from a separate faucet wallet, limited per wallet and per network. **Win card:** a winning bet can be shared as an image with the payout, multiplier and round. **Install on the phone:** the site has a web app manifest, so it can be added to the home screen and opens full screen. | A share link for the round proof. |
| **Real player count.** Each round in `market/history.json` lists the wallets that bet on it. The home page and `/stats` count the outside wallets and their bets. Our own wallets (demo bots, the example agent, the oracle, the faucet) are listed in [`app/public/data/demo-wallets.json`](app/public/data/demo-wallets.json) and left out. | No player count. |
| **A new home page** that opens on the live round, a shorter menu, and a bet feed that tags our demo bots and the example agent. | Landing page with cards. |
| Oracle moved to batch payouts and round closing; history publishing; the replay show also updates the leaderboard. | Oracle, YOLOX vehicle counting, live cameras, evidence archive, browser recount. |

The program, the odds math, the Blink worker, the agent, the market history and the stats page are new code. The vision pipeline, the cameras and most of the web app come from Dev3pack and were adapted to the new program.

## Try it in 30 seconds

1. In Phantom, Backpack or Solflare, switch the network to **Devnet**.
2. Open [hsankc.github.io/Cross-line/#/live](https://hsankc.github.io/Cross-line/#/live) and connect the wallet.
3. Press **Get 0.2 test SOL** under the header (once a day per wallet).
4. Pick Under, Range or Over before betting closes. About a minute later the count is on-chain and a winning bet is paid to the wallet.

Test SOL has no value. Rounds run while the operator's machine is online; when it is not, the site shows replays.

## Links

| What | Where |
| --- | --- |
| Live app | [hsankc.github.io/Cross-line](https://hsankc.github.io/Cross-line/) |
| Open market stats | [hsankc.github.io/Cross-line/#/stats](https://hsankc.github.io/Cross-line/#/stats) |
| Agents page | [hsankc.github.io/Cross-line/#/agents](https://hsankc.github.io/Cross-line/#/agents) |
| Leaderboard | [hsankc.github.io/Cross-line/#/leaderboard](https://hsankc.github.io/Cross-line/#/leaderboard) |
| Program `crossline` (devnet) | [`B6hniv7UgqUtVRVRqrm1dsp6ZRrohoVdGg1z9BUPDKo5`](https://explorer.solana.com/address/B6hniv7UgqUtVRVRqrm1dsp6ZRrohoVdGg1z9BUPDKo5?cluster=devnet) |
| Program source and tests | [`programs/crossline/src`](programs/crossline/src) · [`tests/flow.rs`](programs/crossline/tests/flow.rs) |
| IDL | [`idl/crossline.json`](idl/crossline.json) |
| Blink (Solana Action) | [hsankc.github.io/Cross-line/#/blink](https://hsankc.github.io/Cross-line/#/blink) renders the live round's Solana Action as a Blink card in the app (dial.to, the public Blink viewer, was offline on 8 Dec) · source [`blink/src/index.ts`](blink/src/index.ts) |
| Market history (open data) | [`market/history.json` on the `evidence` branch](https://github.com/hsankc/Cross-line/blob/evidence/market/history.json) · Dev3pack archive [`archive-rounds.json`](app/public/data/archive-rounds.json) |
| Agent | [`agent/`](agent) |
| Previous version (Dev3pack) | [hsankc/traffic-bet](https://github.com/hsankc/traffic-bet) |
| Team | Hasan Kaşıkcı (solo) |

## Market design

Each round is a **three-way parimutuel market**: three pools, Under, Range and Over. The range `lo–hi` is set from recent counts so that all three sides are plausible. The replay show reuses a few recorded clips with fixed counts, so there the line also moves by a random step of up to 3 that does not depend on the clip; without it, the clip alone decided the side. Under wins if the count is `< lo`, Range if `lo ≤ count ≤ hi`, Over if `count > hi`.

**Price.** A side's implied probability is its share of the total pool. Its multiplier is what one lamport on that side returns if it wins:

```text
fee        = floor(total * fee_bps / 10,000)   only when the round has both winners and losers, else 0
payout     = floor(stake * (total - fee) / winning_pool)
multiplier = payout / stake
```

The demo uses `fee_bps` 200 (2%). 20% of the fee goes to the camera's host and 80% to the treasury.

**Price protection.** In a parimutuel pool your price moves when others bet after you, and also between the moment you see a quote and the moment your bet lands. Every bet carries `min_payout`. The program recomputes your payout with your stake added to the pools. If the payout is lower than `min_payout`, the bet is rejected. The app sets `min_payout` 10% below the quote it shows. The quote is computed by [`client/src/odds.ts`](client/src/odds.ts), which mirrors the program's integer math; its unit tests check the same rounding rules as the program.

**Adding to a position.** A wallet can add to its bet on the same side. The program keeps one position per wallet per round.

**Resolution.** The oracle settles with the count and the SHA-256 of its evidence file. A 30-second challenge window follows, in which the admin can void a disputed round and everyone is refunded. If the oracle misses its deadline, anyone can expire the round, and that also refunds everyone.

**Settlement and cleanup.** After the challenge window anyone can call `payout_batch`, which pays many bets in one atomic transaction. Then `close_round` sends the fee to host and treasury, sends rounding dust to the treasury and returns the round's rent. Nobody has to claim, and no account is left open.

## The four features

### A. Bet from a link (Solana Actions / Blinks)

[`blink/`](blink) is a Cloudflare Worker that turns the current round into a [Solana Action](https://solana.com/developers/guides/advanced/actions). One link always points at the round that is open now:

- `GET /api/actions/bet` returns the card: the camera, the range, live odds for each side, time left, and buttons for 0.01 SOL on Under, Range or Over, plus a custom side and amount.
- `POST /api/actions/bet?side=over&amount=0.01` returns an unsigned v0 transaction with `place_bet` and price protection from the same odds math. The wallet signs it.
- `GET /api/markets` returns the live market as JSON: pools, implied probabilities and multipliers.
- `/actions.json` maps `/bet` to the Action, so a shared site link unfurls as a Blink.

The Worker refuses to build a bet for the camera's host or for a side opposite to the wallet's existing position, because the program would reject both. The RPC key stays in a Worker secret. The live game has a **Share as Blink** button that posts the round to X or copies the link.

**Hosting.** The worker is written for Cloudflare Workers (`npm -w blink run deploy`). For the demo it runs on the operator's machine instead, which needs no Cloudflare account: [`oracle/src/blink-host.ts`](oracle/src/blink-host.ts) starts `wrangler dev` and a Cloudflare quick tunnel to that one port. It checks that the public address answers and writes it to `live/blink.json` on the `evidence` branch. The app reads that file, so the share button and the stable link [`/#/blink`](https://hsankc.github.io/Cross-line/#/blink) follow the tunnel when its address changes.

### B. Live odds

The bet cards show each side's pool share as a bar and a percentage, plus the multiplier. Before you sign, the panel shows "you would get ≈ X SOL", the protected amount and an explanation of price protection, in English and Turkish.

### C. Open market data and calibration

When a round resolves or is voided, the oracle appends a record to [`market/history.json`](https://github.com/hsankc/Cross-line/blob/evidence/market/history.json): camera, range, count, winning side, the three pools, bettors and time. The format is in [`oracle/src/market-history.ts`](oracle/src/market-history.ts). The `/stats` page reads it and shows:

- **Calibration**: every side of every resolved market goes into a bucket by the probability its pool share implied (0–10%, 10–20%, …), and each bucket shows how often those sides actually won. A well-priced market lies on the diagonal.
- Outcome mix, void rate, volume and bettors.
- Per-camera counts: mean, spread and number of rounds, which is what the range is set from.
- The last 20 rounds, each linking to its proof page.

All of it can be downloaded. The live market is also served as JSON at `/api/markets`.

<p align="center"><img src="docs/images/v2-stats.jpg" alt="Open market data page: findings from the archive, totals and the calibration chart" width="80%"></p>

**The Dev3pack archive.** The previous program never closed its round accounts, so every round played at Dev3pack is still on devnet. [`oracle/src/import-dev3pack.ts`](oracle/src/import-dev3pack.ts) reads them back into the same format: 1,087 finished three-way rounds (923 settled, 164 voided), 25 cameras, 40.6 test SOL in 1,580 bets. The first night's 385 two-way rounds used an older layout and are left out. `/stats` opens on this archive until the new program has played enough rounds. What it showed:

- **Under won 45.1% of the time, Range 28.3%, Over 26.7%.** Counts are small: the median is 3 vehicles in 30 seconds, and 29% of windows counted none. A range of median ± 1 cannot split such counts evenly. We replayed other range rules on the archive (terciles, shorter windows, a drift correction) and none balanced the sides much better. The fix is a longer counting window, which is on the roadmap. A parimutuel market does not need even sides, but its prices should reflect them.
- **The crowd's prices did not.** Most stakes came from demo bots betting at random, and on the calibration chart the pool's implied probability barely predicts the winner.

### D. Agents with on-chain budgets

An **allowance** lets a wallet hand an agent a budget without handing over its keys:

```text
set_allowance(agent, per_bet_cap, expires_at, deposit)   owner locks SOL in an Allowance PDA
place_bet_for(side, amount, min_payout)                  agent bets from it, as the owner
revoke_allowance()                                       owner takes back what is left, any time
```

The program checks that each bet is at most `per_bet_cap`, that the allowance has not expired and that the budget covers the stake. The position belongs to the **owner**, so winnings and refunds go to the owner's wallet. The agent's key pays transaction fees. The rent of a new bet account comes out of the budget and returns to the owner when the bet closes. The agent cannot send the budget anywhere else.

Owners can grant, top up and revoke budgets from the **`/agents` page** with their wallet, or from the CLI below. The page also shows the example agent we run, read from its allowance on-chain: budget left, cap, spent and number of bets. Its bets carry an "agent" tag in the live bet feed.

<p align="center"><img src="docs/images/v2-agents.jpg" alt="Agents page: grant a budget, and the example agent's allowance read on-chain" width="80%"></p>

[`agent/agent.ts`](agent/agent.ts) is an example agent. For the open round it estimates P(Under / Range / Over) from the open market history. It takes the camera's last 6 counts against this round's range and blends them with the win rates of past markets, which corrects for the Under bias above. It compares that with the pool's price and, if one side's expected value clears 10%, bets a quarter-Kelly stake with price protection. It reads the Dev3pack archive first and the live history after it. Every decision is logged with the model's numbers. The model is in [`agent/model.ts`](agent/model.ts) and has tests.

**Backtest on the Dev3pack archive** ([`agent/backtest.ts`](agent/backtest.ts)). Rounds are replayed in the order they closed. At each round the model sees only earlier rounds and decides on the pools at close, and its stake joins the pool before the program's payout math is applied:

| Strategy | Bets | Hit rate | Staked | Net | Return on stake |
| --- | ---: | ---: | ---: | ---: | ---: |
| Agent (edge ≥ 10%, ¼ Kelly, cap 0.02 SOL) | 447 | 54.6% | 8.94 SOL | +6.91 SOL | +77% |
| Always the favourite, 0.01 SOL | 803 | 31.6% | 8.03 SOL | −5.05 SOL | −63% |
| Always Range, 0.01 SOL | 923 | 28.3% | 9.23 SOL | +0.16 SOL | +2% |
| Always the longest shot, 0.01 SOL | 803 | 30.6% | 8.03 SOL | −4.14 SOL | −52% |

The multi-class Brier score (lower is better) over the 803 settled rounds with stakes is 0.572 for the model, 0.667 for a flat one-third guess and 1.178 for the pool's implied probabilities. The first version of the model, which used each camera's whole history, scored 0.708. We chose "last 6 counts, weight 3" on this same archive, so the figures are in-sample. Most of the counterparties were random demo bots, so this shows that the model reads the data correctly. It does not show that it would beat real traders.

```sh
npx tsx agent/allowance.ts grant --agent <agent address> --cap 0.02 --budget 0.2 --days 1
npx tsx agent/agent.ts --owner <owner address>
npx tsx agent/backtest.ts                       # replay on app/public/data/archive-rounds.json
```

## How a round works

```mermaid
sequenceDiagram
    participant O as Oracle
    participant P as crossline program
    participant U as Player / Blink / Agent
    participant A as Admin

    O->>P: create_round(commitment, range lo-hi, schedule)
    U->>P: place_bet(side, amount, min_payout) / place_bet_for(...)
    Note over O: 30 s of live video, YOLOX boxes, line crossings
    O->>P: settle_round(count, evidence hash)
    opt challenge window (30 s)
        A->>P: void_round (refund everyone)
    end
    O->>P: payout_batch (8 bets per transaction, atomic)
    O->>P: close_round (fee to host + treasury, rent back)
    O-->>U: market/history.json updated
```

```mermaid
stateDiagram-v2
    [*] --> Open: create_round
    Open --> Open: place_bet / place_bet_for before bets_close_at
    Open --> Settled: settle_round(count, evidence hash)
    Open --> Void: void_round (admin) or expire_round (anyone, after the deadline)
    Settled --> Void: void_round during the challenge window
    Settled --> Closed: payout_batch for every bet, then close_round
    Void --> Closed: payout_batch refunds, then close_round
    Closed --> [*]
```

## The program

`crossline` ([Explorer](https://explorer.solana.com/address/B6hniv7UgqUtVRVRqrm1dsp6ZRrohoVdGg1z9BUPDKo5?cluster=devnet)), Anchor 1.2.2. It holds every stake, keeps the clock, derives the winner and pays out. The operator has no instruction that withdraws stakes or sends a payout anywhere but the bet's owner.

### Accounts

| Account | Seeds | Holds |
| --- | --- | --- |
| `Config` | `["config"]` | Admin, oracle, treasury, `fee_bps`, `host_share_bps`, `challenge_secs`, `round_count`. |
| `Camera` | `["camera", host, name]` | Host, name, country, status (Pending, Approved, Suspended), rounds, earnings. |
| `Round` | `["round", u64_le(id)]` | Camera, host, rent payer, commitment, range, schedule, status, count, evidence hash, winner, three pools, fee, bettors, `open_bets`, `paid_out`. Holds the stakes. |
| `Bet` | `["bet", round, owner]` | Owner, side, amount, and who placed it (the owner or an agent). |
| `Allowance` | `["allowance", owner, agent]` | Per-bet cap, expiry, amount spent, number of bets. Holds the agent's budget. |

### Instructions

| Instruction | Who | Checks |
| --- | --- | --- |
| `init_config`, `update_config` | Admin | Fee ≤ 10%, host share ≤ 100%, challenge window ≤ 1 day. |
| `register_camera`, `set_camera_status` | Host, Admin | Name and country format; cameras start Pending. |
| `create_round` | Oracle | Camera approved, `lo ≤ hi`, `now < bets_close_at < window_end_at < settle_deadline`. |
| `place_bet(side, amount, min_payout)` | Player | Round open and before cutoff, stake ≥ 0.001 SOL, not the camera's host, same side when adding, payout ≥ `min_payout`. |
| `settle_round(count, evidence_hash)` | Oracle | `window_end_at ≤ now ≤ settle_deadline`; derives winner and fee. |
| `void_round` / `expire_round` | Admin / anyone | Open, or settled within the challenge window / past the deadline. |
| `payout_batch` | Anyone | Payouts open. Each (bet, owner) pair must be a bet of this round paid to its owner; one bad pair rolls back the whole batch. Pays, closes each bet, returns its rent. |
| `claim` | Bet owner | Same rules for one bet; a fallback. |
| `close_round` | Anyone | Payouts open and `open_bets == 0`. Fee to host and treasury, dust to treasury, rent to the payer. |
| `set_allowance`, `revoke_allowance` | Owner | Expiry in the future and at most 30 days; revoke returns everything left. |
| `place_bet_for(side, amount, min_payout)` | Agent | Same as `place_bet` for the owner, plus `amount ≤ per_bet_cap`, not expired, budget covers stake and rent. |

Events carry the pools on every bet (`BetPlaced`) and at settlement (`RoundSettled`), so the market can be rebuilt from the chain. Error codes are in the IDL.

### Tests

13 LiteSVM tests in [`programs/crossline/tests/flow.rs`](programs/crossline/tests/flow.rs) run the program in an in-process Solana VM:

- one batch pays winners on all three sides, and `close_round` then splits the fee, sends rounding dust to the treasury and returns the rent, with every lamport accounted for;
- a batch with one invalid pair fails as a whole: nobody is paid and no account is closed;
- price protection: a quote that went stale after another bet on the same side is rejected;
- bets: minimum stake, the host ban, the cutoff, and adding to a position on the same side only;
- refunds without a fee when nobody bet against the winner or nobody picked it, and full refunds when an unsettled round expires;
- the challenge window blocks payouts and claims, and only the admin can void during it;
- allowances: the per-bet cap, expiry and agent identity are enforced, and winnings go only to the owner;
- config, camera approval, oracle-only rounds with a valid schedule, inclusive range bounds, and owner claims.

```sh
anchor build && cargo test -p crossline
```

## Proof on devnet

`oracle/src/e2e-devnet.ts` runs one full round against the deployed program and prints every signature. Two wallets bet, one of them adds to its position, an agent bets for its owner from an allowance, the oracle settles, one `payout_batch` pays all three bets, and `close_round` closes the round.

| Step | Transaction |
| --- | --- |
| Round 1 created on camera `world-sofia`, range 3–6 | [gjsRrzJM…](https://explorer.solana.com/tx/gjsRrzJM1Vo6jkJyRRucWo48g5JZjsdjEQwq88qHDG81CXFxEwP1nm65LmSvUwCgzzxWtP7fZrb1VQsdZUjK5KE?cluster=devnet) |
| Wallet A bets 0.02 SOL on Under | [32CNLmQm…](https://explorer.solana.com/tx/32CNLmQmP4z8WTxpRWEk4yoZo79g1ecVjvC9eAPC1RaXUSJfsPc3WDhbADhYf7T445GTrub2zwTo6r5iKzGYQo7K?cluster=devnet) |
| Wallet B bets 0.03 SOL on Range | [3gdpYH1T…](https://explorer.solana.com/tx/3gdpYH1TdadQr8LVVei3LSnuaiC9sKJHopKATM3Q7BLV8qGeE79c3v4YMy2itD14SYtstAUws54nsyg6Cosyf1ZK?cluster=devnet) |
| Wallet A adds 0.01 SOL to its Under position | [7VDvCk2Y…](https://explorer.solana.com/tx/7VDvCk2YjFBuRvELGMgeRGYnn1YGz4qiJqtyjBZUms1txJNag4sLmDvcK6a86Y1rnrAuPZowDsbE3Tx2Uti8pRv?cluster=devnet) |
| Owner grants an agent 0.1 SOL, 0.02 SOL per bet, for 1 hour | [2JR82PnL…](https://explorer.solana.com/tx/2JR82PnL9mhp7ENQcM1wyUcaDXM9fEXU8Pr2ZBAqkMpwjNWG1KEVVGvxXPX7Y43GHVJqzu2LGSUkubq72ysQrMs7?cluster=devnet) |
| Agent bets 0.01 SOL on Over for its owner (`place_bet_for`) | [4igbgjCG…](https://explorer.solana.com/tx/4igbgjCGrJt5g1HcbfFcgwZxWqzzh97ZqgVaCEGdAFBN8C5FQjECdZ6q2cxHWP2qnoVTnWFqPBD8E8z1mpwPRobw?cluster=devnet) |
| Oracle settles with count 5: Range wins | [wkwhEhpY…](https://explorer.solana.com/tx/wkwhEhpYsS9WkHFhiKsYRF4z6K6kZNMwupdCWJq9mpKNZU8JmTRX6xk7uAh3MFSJGZdWfCXk3BDALmRsV2pps5v?cluster=devnet) |
| `payout_batch`: all three bets paid and closed in one transaction | [5xAH9Yf9…](https://explorer.solana.com/tx/5xAH9Yf9nBk9A4d7mzeRaqhsY5RNnuG9HNSYaVJgDfLv3o9Fw7x61KSFp2z2LTWzz6tHUKuGF6Zns7aamhXPvvhM?cluster=devnet) |
| `close_round`: 0.0014 SOL fee to host and treasury, rent back, round closed | [5uvDrTWr…](https://explorer.solana.com/tx/5uvDrTWrR1RALb29GnVbBUGsP5yEC4R82KsoZGHpUEjUvEettEtTTSDcZzM7PNLZymgRHgaXoektR2CJYabBaD3a?cluster=devnet) |
| Owner revokes the allowance and gets the rest back | [38zwV3rn…](https://explorer.solana.com/tx/38zwV3rnLUWVsb3irvCvhiuu5SF5L7RtLH78Ap48ZVCkRWs2qDekxHsFAe1YePBLaPG4wR9BX81pPLYDKoDPofvX?cluster=devnet) |

Checked by the script afterwards: the round account and all three bet accounts are closed. Wallet B received 0.0686 SOL for its 0.03 SOL stake (0.07 SOL pool minus the 2% fee), +0.038595 SOL net after its transaction fee. Wallet A lost its 0.03 SOL stake and got its bet rent back. Two bets that should fail were sent and rejected by the program: one with a `min_payout` higher than the pool could pay, and an agent bet of 0.05 SOL over its 0.02 SOL cap. The log is reproduced by `CLUSTER=devnet npx tsx oracle/src/e2e-devnet.ts`.

**A bet through the Blink.** [`oracle/src/blink-check.ts`](oracle/src/blink-check.ts) does what a wallet does with the Action. It fetches the card from the public address, POSTs a wallet address, signs the transaction the worker returned and sends it. Round #3, 0.01 SOL on Range from a demo wallet: [5F6hoc5z…](https://explorer.solana.com/tx/5F6hoc5zK7hYeFrmWbJs1zTrAT9Bhca9svK6niFFgwgaYsKg5itH5wnatYtXCpgpf9UfXbizaSeFFjTrpNab76XQ?cluster=devnet).

## Why Solana

- **Fast rounds.** A bet has to land before an on-chain cutoff 45 seconds after the round opens. Short slots and fast confirmation make an 80-second market practical.
- **Cheap transactions.** A 5,000-lamport base fee makes 0.001 SOL stakes, batch payouts and closing every round affordable.
- **Actions and Blinks.** A market can live inside a post or a chat message, and the wallet signs a transaction the server built.
- **No custodian.** Stakes, budgets and payouts follow the program's rules. PDAs let anyone find any round, bet or allowance and build their own client or agent.

## Trust model

- **One oracle.** The oracle chooses the camera and schedule and supplies the count. It cannot withdraw stakes or redirect payouts. Its source commitment is on-chain before the first bet. The SHA-256 of the full evidence (every detection box and crossing) is written at settlement and archived publicly. The proof page recomputes the hash and recounts the published boxes in the browser.
- **Measured, not assumed.** The calibration chart and the findings on `/stats` show whether the market and the oracle's ranges behave as they should. The archive is how we found the Under bias.
- **Safety nets.** A 30-second challenge window with admin void, and expiry into full refunds if the oracle goes quiet.
- **Hosts cannot bet** on their own camera.
- **Known limits.** Multiple independent oracles, staked challenges and attested counting are future work.

## Vehicle counting (from Dev3pack)

`ffmpeg` decodes the camera's HLS stream at 8 frames a second. **YOLOX-tiny** on ONNX Runtime detects cars, motorcycles, buses and trucks. A shared tracker ([`client/src/counting.ts`](client/src/counting.ts)) counts each track once when it crosses the line drawn for that camera. The browser runs the same tracker on the published boxes to reproduce the count. Cameras: Louisiana DOTD (511LA) interstates and Yogyakarta city intersections, plus recorded replay clips.

## Run it

Rust 1.89, Solana CLI 4.3, Anchor CLI 1.2.2, Node.js 24.

```sh
anchor build && cargo test -p crossline        # program + 13 LiteSVM tests
npm install
npm run client:gen                             # Codama client from idl/crossline.json
npm test -w client                             # odds math tests
npm run dev                                    # app at http://localhost:5173/Cross-line/  (add ?mock=1 for sample data)
npm run blink:dev                              # Blink worker at http://localhost:8787
npx tsx oracle/src/blink-host.ts               # Blink worker + public tunnel, address published for the app
```

Operating on devnet (operator keypair from `KEYPAIR` or `~/.config/solana/id.json`, RPC from `RPC_URL` in the git-ignored `.env`):

```sh
CLUSTER=devnet npm -w oracle run setup -- --live-video-only     # config + cameras, idempotent
CLUSTER=devnet npm -w oracle run live:video -- --publish        # oracle: rounds, counting, settle, batch payouts, history
CLUSTER=devnet npm -w oracle run bots                           # demo bettors, labelled as bots
CLUSTER=devnet npx tsx oracle/src/e2e-devnet.ts                 # one full round with signatures
```

To deploy the Blink: `npx wrangler login`, `npx wrangler secret put RPC_URL`, then `npm -w blink run deploy`.

### Repository layout

```text
programs/crossline/   Anchor program and LiteSVM tests
client/               Codama client on @solana/kit, odds math, shared vehicle counter
oracle/               Round loop, counting, settlement, batch payouts, market history, devnet scripts
blink/                Cloudflare Worker: Solana Action and /api/markets
agent/                Allowance CLI, the example value agent, its model and the backtest
app/                  React + Vite web app: live game, odds, stats, agents, proofs
```

## Credits and disclaimer

- Live video: Louisiana DOTD via [511LA](https://511la.org/) and Pemerintah Kota Yogyakarta via [cctv.jogjakota.go.id](https://cctv.jogjakota.go.id/). Replay clips from Pexels and Wikimedia Commons (licences listed in the [previous README](https://github.com/hsankc/traffic-bet#credits-and-disclaimer)).
- YOLOX by Megvii (Apache-2.0). Anchor, `@solana/kit`, Codama, LiteSVM, Wrangler, React, Vite, hls.js are open-source dependencies.
- Code written with the AI coding agents Claude (lead) and Codex (builder), directed by the project owner (see [`AGENTS.md`](AGENTS.md)).

Crossline is a **DEMO** on Solana devnet with test SOL only. It does not operate a gambling service or offer real-money wagering.

<p align="center">
  <img src="docs/images/logo.png" alt="Crossline logo" width="120"><br>
  <sub>MIT License. Built solo by Hasan Kaşıkcı.</sub>
</p>
