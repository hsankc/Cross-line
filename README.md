<p align="center">
  <img src="docs/images/banner.png" alt="Crossline: how many vehicles cross the line? Bet on it live." width="100%">
</p>

<h3 align="center">A prediction market on what real cameras count. Bet on the world's traffic and watch the count.</h3>

<p align="center">
  <img src="https://img.shields.io/badge/Solana-devnet-9945FF?logo=solana&logoColor=white" alt="Solana devnet">
  <img src="https://img.shields.io/badge/Anchor-1.2.2-1f6feb" alt="Anchor 1.2.2">
  <img src="https://img.shields.io/badge/Rust-1.89-orange?logo=rust" alt="Rust 1.89">
  <img src="https://img.shields.io/badge/LiteSVM-13_tests-2ea44f" alt="13 LiteSVM tests">
  <img src="https://img.shields.io/badge/vision-YOLOX--tiny_%C2%B7_ONNX-e5b75f" alt="YOLOX-tiny on ONNX Runtime">
  <img src="https://img.shields.io/badge/Solana_Actions-Blinks-14F195" alt="Solana Actions and Blinks">
  <img src="https://img.shields.io/badge/React-Vite-61DAFB?logo=react&logoColor=black" alt="React and Vite">
  <img src="https://img.shields.io/badge/license-MIT-lightgrey" alt="MIT license">
  <img src="https://img.shields.io/badge/DEMO-test_SOL_only-red" alt="Demo, test SOL only">
</p>

<p align="center">
  <b><a href="https://hsankc.github.io/Cross-line/">▶ Play now</a></b> ·
  <a href="#how-a-round-works">How it works</a> ·
  <a href="#pages">Pages</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#the-smart-contract">Smart contract</a> ·
  <a href="#vehicle-counting">Computer vision</a> ·
  <a href="#roadmap">Roadmap</a>
</p>

---

**Crossline** is a parimutuel prediction market on things that can be counted in the real world. Today the event is traffic. A public camera shows a road with a gold line across it, and every round asks one question: how many vehicles will cross that line in the next 30 seconds? Players pick **Under**, **Range** or **Over**. Their stakes go into an escrow owned by a Solana program. A computer-vision oracle counts the vehicles and writes the count and a hash of its evidence on-chain. The program then picks the winning side and pays every winner straight to their wallet. Nobody holds the money except the program, and anyone can re-check every count.

A round takes about a minute and a half, so a market opens, prices, resolves and pays out about 40 times an hour. You can watch the odds move as bets come in, check the oracle against its own public history, bet from a link in a post, or give a bot a budget that the program enforces.

> **DEMO.** Runs on Solana devnet with test SOL only. It is not a gambling service and takes no real money.

<table>
<tr>
<td width="62%" valign="top">

### At a glance

- **Real cameras, real counts.** 18 public traffic cameras in Louisiana (US) and Yogyakarta (Indonesia), plus recorded clips from four cities. YOLOX-tiny counts vehicles at 8 frames a second.
- **A three-way market every ~90 seconds**: 45 s of betting, 30 s of counting, settlement on-chain, then automatic payouts.
- **Live odds with price protection.** Every side shows its probability and multiplier, and the program rejects a bet whose payout fell more than 10% below the quote you saw.
- **Every round is provable.** The evidence hash is on-chain, every detection box is public, and your browser recounts them.
- **Bet from a link.** The open round is a Solana Action, so a post on X or a Telegram message becomes a market card.
- **Agents with budgets.** Lock test SOL for a bot with a per-bet cap and an expiry; the bot can only bet, winnings go to you.
- **Open data.** Every market is published as JSON, with a calibration page that shows how well the crowd priced it.
- **Play in 30 seconds.** Every wallet can take 0.2 test SOL a day from the drop next to the wallet button.

</td>
<td width="38%" align="center" valign="top">

<img src="docs/images/qr.png" alt="QR code to hsankc.github.io/Cross-line" width="210"><br>
<b>Scan to play</b><br>
<a href="https://hsankc.github.io/Cross-line/">hsankc.github.io/Cross-line</a>

</td>
</tr>
</table>

<p align="center">
  <img src="docs/images/counting.gif" alt="YOLOX boxes on a traffic clip; the counter goes up as each vehicle crosses the gold line" width="720"><br>
  <sub>Vehicle detection and counting: every box is a YOLOX detection, and the counter goes up once per vehicle at the gold line.</sub>
</p>

## Contents

- [Status: how it runs today](#status-how-it-runs-today)
- [Links](#links)
- [Screens](#screens)
- [How a round works](#how-a-round-works)
- [Pages](#pages)
- [Architecture](#architecture)
- [The smart contract](#the-smart-contract)
- [Market design and live odds](#market-design-and-live-odds)
- [Bet from a link (Solana Actions and Blinks)](#bet-from-a-link-solana-actions-and-blinks)
- [Agents with on-chain budgets](#agents-with-on-chain-budgets)
- [Open market data](#open-market-data)
- [Vehicle counting](#vehicle-counting)
- [Proof on devnet](#proof-on-devnet)
- [Why Solana](#why-solana)
- [Business model](#business-model)
- [Trust model and fair play](#trust-model-and-fair-play)
- [Tech stack](#tech-stack)
- [Roadmap](#roadmap)
- [Run it locally](#run-it-locally)
- [Operating it on devnet](#operating-it-on-devnet)
- [Credits and disclaimer](#credits-and-disclaimer)

## Status: how it runs today

Crossline has **no server yet**. The oracle, the computer-vision model, the Blink worker, the faucet, the demo bots and the example agent all run on the founder's own PC.

- **When that PC is on**, rounds run back to back, around the clock, and the Blink link and faucet answer.
- **When it is off**, no new rounds open. The site itself stays up on GitHub Pages, and everything that reads the chain or the public data keeps working: past rounds, proofs, stats, the leaderboard and your bets.

Rounds run in one of two modes, and the screen says which:

| Mode | What is counted | When we use it |
| --- | --- | --- |
| **Live** | 18 public traffic cameras, counted in real time by YOLOX-tiny | When the connection is fast enough to pull a live video stream |
| **Replay** | Recorded clips from Sofia, Augsburg, Liverpool and Qom, counted ahead of time by the same pipeline | When the connection is slow; labelled DEMO on screen |

Moving the oracle to an always-on server is the first item on the [roadmap](#roadmap). The setup scripts are ready ([`scripts/server/setup.sh`](scripts/server/setup.sh), [`docs/SERVER.md`](docs/SERVER.md)).

## Links

| What | Where |
| --- | --- |
| Live app | [hsankc.github.io/Cross-line](https://hsankc.github.io/Cross-line/) |
| Program `crossline` (devnet) | [`B6hniv7UgqUtVRVRqrm1dsp6ZRrohoVdGg1z9BUPDKo5`](https://explorer.solana.com/address/B6hniv7UgqUtVRVRqrm1dsp6ZRrohoVdGg1z9BUPDKo5?cluster=devnet) |
| Program source and tests | [`programs/crossline/src`](programs/crossline/src) · [`tests/flow.rs`](programs/crossline/tests/flow.rs) |
| IDL | [`idl/crossline.json`](idl/crossline.json) |
| Blink (Solana Action) | [hsankc.github.io/Cross-line/#/blink](https://hsankc.github.io/Cross-line/#/blink) · source [`blink/src/index.ts`](blink/src/index.ts) |
| Open market data | [`market/history.json`](https://github.com/hsankc/Cross-line/blob/evidence/market/history.json) on the [`evidence` branch](https://github.com/hsankc/Cross-line/tree/evidence) |
| Stats and calibration | [hsankc.github.io/Cross-line/#/stats](https://hsankc.github.io/Cross-line/#/stats) |
| Agents | [`/#/agents`](https://hsankc.github.io/Cross-line/#/agents) · source [`agent/`](agent) |
| Leaderboard | [hsankc.github.io/Cross-line/#/leaderboard](https://hsankc.github.io/Cross-line/#/leaderboard) |
| Team | Hasan Kaşıkcı (solo) |

## Screens

Every page of the live site, taken on 8 December from the running devnet show.

| Live round: vehicles crossing the gold line are counted, odds, bet feed | Round result: the count, the winning side, share card, proof, report |
| --- | --- |
| ![Live round on I-10 in Baton Rouge: the gold counting line across the lanes, 8 vehicles counted, 19 seconds left, odds for Under, Range and Over, stake buttons, Share as Blink and the live bet feed](docs/images/live.jpg) | ![Result card over the camera: round 1011 on I-10 at LA 30, 7 vehicles crossed the line, Over won, with Share card, Round proof and Report a problem buttons](docs/images/live-result.jpg) |
| **Home: the open round and the latest results** | **Cameras: every camera with its poster, rounds and host fees** |
| ![Home page: the pitch on the left, the open round with its gold counting line on the right, totals and the results ticker](docs/images/landing.jpg) | ![Cameras page: camera cards with posters, approval state, rounds played and the host's fees](docs/images/cameras.jpg) |
| **Round proof: anyone checks the result against the chain** | **Share card for a round (1080×1080 PNG)** |
| ![Round proof page: the detections replayed on the gold line, and the source commitment, evidence hash and vehicle count each matching the on-chain value](docs/images/proof.jpg) | ![Share card of round 1015 on I-10 at the I-10/I-12 Split: the camera picture with the gold line, 20 vehicles crossed the line, Over won, the Under, Range and Over ranges](docs/images/share-card.jpg) |
| **Open market data** | **Agents with a budget** |
| ![Stats page: what the data taught us, totals and the calibration chart](docs/images/stats.jpg) | ![Agents page: grant a budget and the example agent's allowance read on-chain](docs/images/agents.jpg) |
| **Bet from a link (Solana Actions and Blinks)** | **Host a camera and earn 20% of its fees** |
| ![Bet from a link page: the open round as a Blink card with its three sides, ready to share](docs/images/blink.jpg) | ![Host a camera page: how hosting works and the form to register a camera](docs/images/host.jpg) |
| **How it works** | **Leaderboard** |
| ![How it works page: the five steps of a round and who does what](docs/images/how-it-works.jpg) | ![Leaderboard of wallets by net result, demo bots and the agent tagged](docs/images/leaderboard.jpg) |

<p align="center"><img src="docs/images/live-mobile.jpg" alt="Live game on a phone: the camera with the gold line and 12 vehicles counted, then the three sides and the stake buttons" width="300"><br><sub>The live game on a phone</sub></p>

*Screenshots of the deployed site on devnet.*

## How a round works

1. **Open (45 s of betting).** The oracle picks a random approved camera and opens a round with a count **range** `lo–hi` (the median of that camera's recent counts, ±1). Before the first bet it commits on-chain to the camera and the time window it will count.
2. **Bet.** Under wins if the count is `< lo`, Range if `lo ≤ count ≤ hi`, Over if `count > hi`. Stakes (minimum 0.001 SOL) sit in the round account. Each bet carries `min_payout`, the price protection. The camera's host cannot bet on its own camera.
3. **Count (30 s).** The oracle reads the camera stream, runs YOLOX-tiny 8 times a second and counts every vehicle whose track crosses the gold line. The site shows the count as it happens.
4. **Settle.** The oracle writes the count and the SHA-256 of the evidence file (every detection box of the window) on-chain. The program derives the winning side and the fee.
5. **Challenge window (30 s).** The admin can void a disputed round, and everyone is refunded.
6. **Pay and close.** Anyone can call `payout_batch`, which pays many bets in one atomic transaction. `close_round` then sends the fee to the camera host and the treasury and returns the rent. Nobody has to claim, and no account is left open.
7. **Safety nets.** A window with an unusable capture is voided right away. If the oracle misses its deadline, anyone can expire the round and every stake is refunded.

```mermaid
sequenceDiagram
    participant O as Oracle
    participant P as crossline program
    participant U as Player / Blink / Agent
    participant A as Admin

    O->>P: create_round(commitment, range lo-hi, schedule)
    U->>P: place_bet(side, amount, min_payout) / place_bet_for(...)
    Note over O: 30 s of video, YOLOX boxes, line crossings, live count on screen
    O->>P: settle_round(count, evidence hash)
    opt challenge window (30 s)
        A->>P: void_round (refund everyone)
    end
    O->>P: payout_batch (8 bets per transaction, atomic)
    O->>P: close_round (fee to host + treasury, rent back)
    O-->>U: market/history.json and leaderboard updated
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

## Pages

The app is in English and Turkish, with light and dark themes, and works on phones (it can be installed to the home screen).

| Page | Path | What it does |
| --- | --- | --- |
| **Home** | [`/`](https://hsankc.github.io/Cross-line/) | The open round as a card: the camera with its real counting line, phase, clock and the three pools. Totals that count up, a ticker of the latest results, how a round works, the four ways in, the business model and why Solana. |
| **Live** | [`/#/live`](https://hsankc.github.io/Cross-line/#/live) | The game. The camera stream (or the replay clip), the countdown, the live vehicle counter, Under / Range / Over with live odds and multipliers, the payout quote with price protection, and the bet feed with our bots and agent tagged. After a round: the result, a link to its proof, a win card to share as an image, and **Share as Blink**. Optional sounds and vibration. |
| **Cameras** | [`/#/cameras`](https://hsankc.github.io/Cross-line/#/cameras) | Every camera with a live preview, its city and local time, its status, the rounds it ran and what its host earned. |
| **My bets** | [`/#/bets`](https://hsankc.github.io/Cross-line/#/bets) | The connected wallet's bets: open, won, lost, refunded. Winners are paid automatically; a claim button stays as a fallback. |
| **Leaderboard** | [`/#/leaderboard`](https://hsankc.github.io/Cross-line/#/leaderboard) | Wallets ranked by net result, updated after every round. Demo bots and the example agent are tagged. |
| **Data** | [`/#/stats`](https://hsankc.github.io/Cross-line/#/stats) | Open market data: the calibration chart, outcome mix, void rate, volume, per-camera counts, what the data taught us, the last rounds and a JSON download. Counts the real outside players. |
| **Agents** | [`/#/agents`](https://hsankc.github.io/Cross-line/#/agents) | Give an agent key a budget from your wallet: per-bet cap, expiry, top up, take back. Shows the example agent's allowance read on-chain. |
| **Bet from a link** | [`/#/blink`](https://hsankc.github.io/Cross-line/#/blink) | The open round's Solana Action rendered as a Blink card, with the link to share on X or Telegram. |
| **Host a camera** | [`/#/host`](https://hsankc.github.io/Cross-line/#/host) | Register a camera on-chain (name and country). After approval, the host earns 20% of the fee of every round on it. |
| **How it works** | [`/#/how`](https://hsankc.github.io/Cross-line/#/how) | The rules and fair play, a round second by second, and what every part of the system does. |
| **Rounds and proofs** | [`/#/rounds`](https://hsankc.github.io/Cross-line/#/rounds) | Every round. A round's proof page shows the commitment, re-hashes the evidence file, replays the detection boxes over the video and recounts them in the browser. |
| **Replays** | [`/#/replays`](https://hsankc.github.io/Cross-line/#/replays) | Recorded clips with the detection overlay, to watch the counter work at any hour. |

Next to the wallet button, a **drop** gives every connected wallet 0.2 test SOL once a day, so a new player or a judge can bet right away.

## Architecture

<p align="center">
  <img src="docs/images/pipeline.gif" alt="Animated pipeline: camera, oracle, vision, count, Solana" width="880">
</p>

```mermaid
flowchart LR
    subgraph pc["Operator PC (today)"]
        CAM["Traffic camera<br/>HLS stream or clip"] --> FF["ffmpeg<br/>8 fps"]
        FF --> YX["YOLOX-tiny<br/>ONNX Runtime"]
        YX --> TR["Tracker<br/>gold-line crossings"]
        TR --> EV["Evidence JSON<br/>SHA-256"]
        BW["Blink worker<br/>Solana Action + faucet"]
        AG["Example agent"]
    end
    subgraph chain["Solana devnet"]
        PRG["crossline program"] --- PDA[("Config · Camera · Round<br/>Bet · Allowance PDAs")]
    end
    EV -- "settle_round, payout_batch, close_round" --> PRG
    EV -- "evidence, history, leaderboard" --> GH[("GitHub<br/>evidence branch")]
    TR -- "live count (SSE)" --> APP["Web app<br/>GitHub Pages"]
    APP -- "place_bet" --> PRG
    GH -- "stats, proofs, recount" --> APP
    BW -- "unsigned place_bet" --> SOC["Posts, chats, wallets"]
    SOC --> PRG
    AG -- "place_bet_for" --> PRG
    GH -- "market history" --> AG
    PRG -- "payouts" --> W["Winners' wallets"]
```

| Part | What it does | Where |
| --- | --- | --- |
| **Solana program** | Holds every stake and agent budget, enforces the timing, derives the winner, pays out in batches, splits the fee, closes accounts. | [`programs/crossline`](programs/crossline) |
| **Oracle** | Opens rounds, reads the camera, counts vehicles, publishes evidence, settles, pays, closes rounds, writes the market history and the leaderboard. | [`oracle/src/live-video.ts`](oracle/src/live-video.ts), [`replay-show.ts`](oracle/src/replay-show.ts) |
| **Computer vision** | Decodes video, detects vehicles (YOLOX, plus a night detector) and counts line crossings. | [`oracle/src/detect-yolox.ts`](oracle/src/detect-yolox.ts), [`detect-night.ts`](oracle/src/detect-night.ts) |
| **Shared counter** | One tracker used by the oracle and by the browser, so a recount gives the same number. | [`client/src/counting.ts`](client/src/counting.ts) |
| **Generated client** | Typed instructions and accounts generated by Codama from the IDL, on `@solana/kit`, plus the odds math and PDA helpers. Shared by the app, oracle, worker and agent. | [`client/`](client) |
| **Web app** | Every page above. | [`app/src`](app/src) |
| **Blink worker** | Serves the open round as a Solana Action, the live market as JSON, and the daily faucet. | [`blink/src/index.ts`](blink/src/index.ts) |
| **Agent** | Allowance CLI, a value model on the open data, and its backtest. | [`agent/`](agent) |
| **Open data** | Market history, evidence files, leaderboard and service addresses on a public git branch. | [`evidence` branch](https://github.com/hsankc/Cross-line/tree/evidence) |

## The smart contract

`crossline` ([Explorer](https://explorer.solana.com/address/B6hniv7UgqUtVRVRqrm1dsp6ZRrohoVdGg1z9BUPDKo5?cluster=devnet)) is an Anchor 1.2.2 program. It holds every stake, keeps the clock, derives the winner and pays out. The operator has no instruction that withdraws stakes or sends a payout anywhere but the bet's owner.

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

## Market design and live odds

Each round is a **three-way parimutuel market** with three pools: Under, Range and Over. Players bet against each other, never against the house. The range `lo–hi` comes from the camera's recent counts so that every side is plausible. In replay mode the line also moves by a random step of up to 3 that does not depend on the clip; otherwise a reused clip would decide the side.

**Price.** A side's implied probability is its share of the total pool. Its multiplier is what one lamport on that side returns if it wins:

```text
fee        = floor(total * fee_bps / 10,000)   only when the round has both winners and losers, else 0
payout     = floor(stake * (total - fee) / winning_pool)
multiplier = payout / stake
```

The demo uses `fee_bps` 200 (2%). 20% of the fee goes to the camera's host and 80% to the treasury.

**Price protection.** In a parimutuel pool your price moves when others bet after you, and also between the moment you see a quote and the moment your bet lands. Every bet carries `min_payout`. The program recomputes your payout with your stake added to the pools and rejects the bet if it is lower than `min_payout`. The app sets `min_payout` 10% below the quote it shows, and nothing is charged for a rejected bet. The quote comes from [`client/src/odds.ts`](client/src/odds.ts), which mirrors the program's integer math; its unit tests check the same rounding rules.

**Live odds on screen.** The bet cards show each side's pool share as a bar and a percentage, plus the multiplier. Before you sign, the panel shows "you would get ≈ X SOL" and the protected amount.

**Adding to a position.** A wallet can add to its bet on the same side; the program keeps one position per wallet per round.

**Resolution and cleanup.** Settlement carries the count and the evidence hash. After the 30-second challenge window `payout_batch` pays everyone and `close_round` returns the rent.

## Bet from a link (Solana Actions and Blinks)

[`blink/`](blink) is a Cloudflare Worker that turns the open round into a [Solana Action](https://solana.com/developers/guides/advanced/actions). One link always points at the round that is open now:

- `GET /api/actions/bet` returns the card: the camera, the range, live odds for each side, time left, and buttons for 0.01 SOL on Under, Range or Over, plus a custom side and amount.
- `POST /api/actions/bet?side=over&amount=0.01` returns an unsigned v0 transaction with `place_bet` and price protection from the same odds math. The wallet signs it.
- `GET /api/markets` returns the live market as JSON: pools, implied probabilities and multipliers.
- `GET` / `POST /api/faucet` is the daily test SOL: 0.2 SOL per wallet per day, from a separate faucet wallet, with a per-network limit.
- `/actions.json` maps `/bet` to the Action, so a shared site link unfurls as a Blink.

The worker refuses to build a bet for the camera's host or for a side opposite to the wallet's existing position, because the program would reject both. The RPC key stays in a worker secret.

**Hosting today.** The worker is written for Cloudflare Workers (`npm -w blink run deploy`). For now it runs on the founder's PC: [`oracle/src/blink-host.ts`](oracle/src/blink-host.ts) starts `wrangler dev` and a public tunnel to that one port (a Cloudflare quick tunnel, or `--tunnel ssh` through localhost.run), restarts the worker or the tunnel when either stops answering, checks that the public address answers and writes it to `live/blink.json` on the `evidence` branch. The app reads that file, so the share button and the stable link [`/#/blink`](https://hsankc.github.io/Cross-line/#/blink) follow the tunnel when its address changes.

## Agents with on-chain budgets

An **allowance** lets a wallet hand a bot a budget without handing over its keys:

```text
set_allowance(agent, per_bet_cap, expires_at, deposit)   owner locks SOL in an Allowance PDA
place_bet_for(side, amount, min_payout)                  agent bets from it, as the owner
revoke_allowance()                                       owner takes back what is left, any time
```

The program checks that each bet is at most `per_bet_cap`, that the allowance has not expired and that the budget covers the stake. The position belongs to the **owner**, so winnings and refunds go to the owner's wallet. The agent's key pays only transaction fees. The rent of a new bet account comes out of the budget and returns to the owner when the bet closes. The agent cannot send the budget anywhere else.

Owners grant, top up and revoke budgets on the **`/agents` page** with their wallet, or from the CLI. The page also shows the example agent we run, read from its allowance on-chain: budget left, cap, spent and number of bets. Its bets carry an "agent" tag in the live bet feed and on the leaderboard.

[`agent/agent.ts`](agent/agent.ts) is that example agent. For the open round it estimates P(Under / Range / Over) from the open market history: the camera's last 6 counts against this round's range, blended with the win rates of past markets. It compares that with the pool's price and, if one side's expected value clears 10%, bets a quarter-Kelly stake with price protection. Every decision is logged with the model's numbers. The model is in [`agent/model.ts`](agent/model.ts) and has tests.

**Backtest** ([`agent/backtest.ts`](agent/backtest.ts)) on the archive of 1,087 rounds from our first test season on devnet (27–29 November). Rounds are replayed in the order they closed; at each round the model sees only earlier rounds, and its stake joins the pool before the program's payout math is applied:

| Strategy | Bets | Hit rate | Staked | Net | Return on stake |
| --- | ---: | ---: | ---: | ---: | ---: |
| Agent (edge ≥ 10%, ¼ Kelly, cap 0.02 SOL) | 447 | 54.6% | 8.94 SOL | +6.91 SOL | +77% |
| Always the favourite, 0.01 SOL | 803 | 31.6% | 8.03 SOL | −5.05 SOL | −63% |
| Always Range, 0.01 SOL | 923 | 28.3% | 9.23 SOL | +0.16 SOL | +2% |
| Always the longest shot, 0.01 SOL | 803 | 30.6% | 8.03 SOL | −4.14 SOL | −52% |

The multi-class Brier score (lower is better) over the 803 settled rounds with stakes is 0.572 for the model, 0.667 for a flat one-third guess and 1.178 for the pool's implied probabilities. We chose "last 6 counts, weight 3" on this same archive, so the figures are in-sample, and most counterparties were random demo bots. The backtest shows that the model reads the data correctly; it does not show that it would beat real traders.

```sh
npx tsx agent/allowance.ts grant --agent <agent address> --cap 0.02 --budget 0.2 --days 1
npx tsx agent/agent.ts --owner <owner address>
npx tsx agent/backtest.ts                       # replay on app/public/data/archive-rounds.json
```

## Open market data

When a round resolves or is voided, the oracle appends a record to [`market/history.json`](https://github.com/hsankc/Cross-line/blob/evidence/market/history.json): camera, range, count, winning side, the three pools, the wallets that bet and the time. The format is in [`oracle/src/market-history.ts`](oracle/src/market-history.ts). The same branch holds every round's evidence file, the leaderboard (`live/leaderboard.json`) and the addresses of the live services (`live/endpoint.json`, `live/blink.json`).

The `/stats` page reads it and shows:

- **Calibration.** Every side of every resolved market goes into a bucket by the probability its pool share implied (0–10%, 10–20%, …), and each bucket shows how often those sides actually won. A well-priced market lies on the diagonal.
- Outcome mix, void rate, volume, bettors and per-camera counts (mean, spread, number of rounds), which is what the range is set from.
- **Real players.** Outside wallets and their bets. Our own wallets (demo bots, the example agent, the oracle, the faucet) are listed in [`app/public/data/demo-wallets.json`](app/public/data/demo-wallets.json) and left out.
- The last rounds, each linking to its proof page, and the whole file as a download.

**What the archive taught us.** On the 1,087 test-season rounds, Under won 45.1% of the time, Range 28.3% and Over 26.7%. Counts are small: the median is 3 vehicles in 30 seconds, and 29% of windows counted none, so a range of median ± 1 cannot split them evenly. We replayed other range rules (terciles, shorter windows, a drift correction) and none balanced the sides much better; the fix is a longer counting window, which is on the roadmap. A parimutuel market does not need even sides, but its prices should reflect them, and the crowd's prices did not: on the calibration chart the pool barely predicted the winner. That gap is what the example agent trades on.

## Vehicle counting

1. **Decode.** `ffmpeg-static` reads the camera's HLS stream (or a clip) and hands RGB frames to the oracle 8 times a second, two segments behind the live edge so the site's player and the oracle see the same moment.
2. **Detect.** **YOLOX-tiny** (Megvii, Apache-2.0) on **ONNX Runtime** (`onnxruntime-node`) finds cars, motorcycles, buses and trucks inside each camera's region of interest, with class-aware non-maximum suppression; boxes below 0.3 confidence are dropped. Large regions are split into overlapping tiles. `YOLOX_MODEL=s|tiny|nano` switches the model.
3. **Night.** YOLOX finds little but headlight glare in dark, low-resolution frames. When the region's mean brightness falls below a threshold, a second detector ([`detect-night.ts`](oracle/src/detect-night.ts)) finds moving vehicles by background subtraction: a running background per camera, the difference above a threshold, dilation and connected components with size limits.
4. **Track and count.** The shared tracker in [`client/src/counting.ts`](client/src/counting.ts) follows each vehicle from frame to frame (nearest-centre matching with deterministic tie-breaking; an IoU and velocity variant is implemented and tested) and counts it once when its anchor crosses the camera's counting segment. Every live camera has its own line `[x1, y1, x2, y2]`, drawn by hand across its lanes; replay clips use the line that the most vehicles cross.
5. **Evidence.** Every box of the 30-second window, the line, the detector and the crossings go into one JSON file. Its SHA-256 is written on-chain with the count, and the file is published on the `evidence` branch.
6. **Recount.** The proof page downloads the file, re-hashes it, and runs the same `counting.ts` on the boxes in your browser. It also plays the boxes over the video, so you can see whether they follow real vehicles.
7. **Turned cameras.** The Louisiana cameras are pan-tilt-zoom, and operators turn and zoom them during the day; a line laid for one view would then miss the lanes. Each of them has a reference view in [`collab/views.json`](collab/views.json), a 48×32 thumbnail saved when its line was checked by eye. Before a round opens, [`view-check.ts`](oracle/src/view-check.ts) compares the edge map of the camera's current picture with it (same view: correlation 0.76–1.00, another view: 0.35 at most). Below 0.5 the camera is skipped for 15 minutes and another one is picked. `npx tsx oracle/src/save-views.ts check` shows the match of every camera.
8. **Live counter.** While the window runs, the oracle streams count updates to the site over Server-Sent Events. The number on screen is display only; settlement uses the on-chain count.

**Speed.** On a laptop CPU (AMD Ryzen 7 5700U) YOLOX-tiny takes about 73 ms a frame on average and YOLOX-S about 206 ms, so tiny keeps up with 8 frames a second ([`eval/report-ct2.md`](eval/report-ct2.md), `npm -w oracle run eval:count`). Replay clips are prepared offline by [`replay-prep.ts`](oracle/src/replay-prep.ts), which also picks the counting line that the most vehicles cross.

## Proof on devnet

[`oracle/src/e2e-devnet.ts`](oracle/src/e2e-devnet.ts) runs one full round against the deployed program and prints every signature. Two wallets bet, one adds to its position, an agent bets for its owner from an allowance, the oracle settles, one `payout_batch` pays all three bets, and `close_round` closes the round.

| Step | Transaction |
| --- | --- |
| Round created on camera `world-sofia`, range 3–6 | [gjsRrzJM…](https://explorer.solana.com/tx/gjsRrzJM1Vo6jkJyRRucWo48g5JZjsdjEQwq88qHDG81CXFxEwP1nm65LmSvUwCgzzxWtP7fZrb1VQsdZUjK5KE?cluster=devnet) |
| Wallet A bets 0.02 SOL on Under | [32CNLmQm…](https://explorer.solana.com/tx/32CNLmQmP4z8WTxpRWEk4yoZo79g1ecVjvC9eAPC1RaXUSJfsPc3WDhbADhYf7T445GTrub2zwTo6r5iKzGYQo7K?cluster=devnet) |
| Wallet B bets 0.03 SOL on Range | [3gdpYH1T…](https://explorer.solana.com/tx/3gdpYH1TdadQr8LVVei3LSnuaiC9sKJHopKATM3Q7BLV8qGeE79c3v4YMy2itD14SYtstAUws54nsyg6Cosyf1ZK?cluster=devnet) |
| Wallet A adds 0.01 SOL to its Under position | [7VDvCk2Y…](https://explorer.solana.com/tx/7VDvCk2YjFBuRvELGMgeRGYnn1YGz4qiJqtyjBZUms1txJNag4sLmDvcK6a86Y1rnrAuPZowDsbE3Tx2Uti8pRv?cluster=devnet) |
| Owner grants an agent 0.1 SOL, 0.02 SOL per bet, for 1 hour | [2JR82PnL…](https://explorer.solana.com/tx/2JR82PnL9mhp7ENQcM1wyUcaDXM9fEXU8Pr2ZBAqkMpwjNWG1KEVVGvxXPX7Y43GHVJqzu2LGSUkubq72ysQrMs7?cluster=devnet) |
| Agent bets 0.01 SOL on Over for its owner (`place_bet_for`) | [4igbgjCG…](https://explorer.solana.com/tx/4igbgjCGrJt5g1HcbfFcgwZxWqzzh97ZqgVaCEGdAFBN8C5FQjECdZ6q2cxHWP2qnoVTnWFqPBD8E8z1mpwPRobw?cluster=devnet) |
| Oracle settles with count 5: Range wins | [wkwhEhpY…](https://explorer.solana.com/tx/wkwhEhpYsS9WkHFhiKsYRF4z6K6kZNMwupdCWJq9mpKNZU8JmTRX6xk7uAh3MFSJGZdWfCXk3BDALmRsV2pps5v?cluster=devnet) |
| `payout_batch`: all three bets paid and closed in one transaction | [5xAH9Yf9…](https://explorer.solana.com/tx/5xAH9Yf9nBk9A4d7mzeRaqhsY5RNnuG9HNSYaVJgDfLv3o9Fw7x61KSFp2z2LTWzz6tHUKuGF6Zns7aamhXPvvhM?cluster=devnet) |
| `close_round`: 0.0014 SOL fee to host and treasury, rent back, round closed | [5uvDrTWr…](https://explorer.solana.com/tx/5uvDrTWrR1RALb29GnVbBUGsP5yEC4R82KsoZGHpUEjUvEettEtTTSDcZzM7PNLZymgRHgaXoektR2CJYabBaD3a?cluster=devnet) |
| Owner revokes the allowance and gets the rest back | [38zwV3rn…](https://explorer.solana.com/tx/38zwV3rnLUWVsb3irvCvhiuu5SF5L7RtLH78Ap48ZVCkRWs2qDekxHsFAe1YePBLaPG4wR9BX81pPLYDKoDPofvX?cluster=devnet) |

Checked by the script afterwards: the round account and all three bet accounts are closed. Wallet B received 0.0686 SOL for its 0.03 SOL stake (0.07 SOL pool minus the 2% fee). Wallet A lost its stake and got its bet rent back. Two bets that should fail were sent and rejected by the program: one with a `min_payout` higher than the pool could pay, and an agent bet of 0.05 SOL over its 0.02 SOL cap.

**A bet through the Blink.** [`oracle/src/blink-check.ts`](oracle/src/blink-check.ts) does what a wallet does with the Action: it fetches the card from the public address, POSTs a wallet address, signs the returned transaction and sends it. 0.01 SOL on Range from a demo wallet: [5F6hoc5z…](https://explorer.solana.com/tx/5F6hoc5zK7hYeFrmWbJs1zTrAT9Bhca9svK6niFFgwgaYsKg5itH5wnatYtXCpgpf9UfXbizaSeFFjTrpNab76XQ?cluster=devnet).

Since then the show has settled more than 880 rounds on this program, each one in the [market history](https://github.com/hsankc/Cross-line/blob/evidence/market/history.json).

## Why Solana

<p align="center"><img src="docs/images/card-why.jpg" alt="Why Solana: about 400 ms slots, 0.000005 SOL base fee, no custodian" width="820"></p>

- **Fast rounds.** A bet has to land before an on-chain cutoff 45 seconds after the round opens. Short slots and fast confirmation make a 90-second market practical.
- **Cheap transactions.** A 5,000-lamport base fee makes 0.001 SOL stakes, batch payouts and closing every round affordable.
- **Actions and Blinks.** A market can live inside a post or a chat message, and the wallet signs a transaction the server built.
- **No custodian.** Stakes, budgets and payouts follow the program's rules. PDAs let anyone find any camera, round, bet or allowance and build their own client or agent.

An off-chain version would make the operator the bookkeeper. Crossline keeps escrow, payouts, refunds and agent budgets in the program and leaves only video processing off-chain, where the oracle publishes evidence that anyone can re-check.

## Business model

| Role | Does | Earns |
| --- | --- | --- |
| **Player** | Stakes on Under, Range or Over, in the app, from a link or through an agent. | Winners share the pool after the fee, in proportion to their stakes. |
| **Camera host** | Registers a public camera for approval. Cannot bet on it. | **20% of every round fee** on their camera. |
| **Oracle** | Opens rounds, counts, publishes evidence, settles and pays. | No fee share. |
| **Treasury (Crossline)** | Runs the platform, approves cameras, can void disputed rounds. | **80% of the fee.** |

```mermaid
pie showData title Where the 2% round fee goes
    "Camera host" : 20
    "Treasury" : 80
```

The fee is 2% of the pool and is taken only when a round has both winners and losers; void rounds and rounds where everyone picked the same side are free. Example: a 10 SOL pool pays 0.2 SOL in fees, 0.04 SOL to the camera host and 0.16 SOL to the treasury. Pools are parimutuel, so Crossline never sets odds or takes a side, and revenue follows volume with no house risk. Next revenue lines are in the [roadmap](#roadmap): verified traffic counts as a data feed, sponsored cameras and an agent API.

## Trust model and fair play

- **One oracle, limited power.** The oracle chooses the camera and schedule and supplies the count. It has no instruction to withdraw stakes or redirect payouts.
- **Commitment before bets.** A round's commitment (camera and window) is fixed on-chain before the first bet. Only frames after betting closes are counted, and the site's player runs a few seconds behind the live edge, so bettors usually have not seen the counted frames. This is not a cryptographic guarantee; the evidence records the window start and end.
- **Evidence.** The SHA-256 of the exact evidence file is written at settlement and the file is public. The proof page re-hashes it and recounts the boxes. A match shows consistency; whether the boxes follow real vehicles is checked by eye in the boxed replay.
- **Measured, not assumed.** The calibration chart and the findings on `/stats` show whether the market and the oracle's ranges behave as they should. That is how we found the Under bias.
- **Safety nets.** A 30-second challenge window with admin void, voids for unusable captures, and expiry into full refunds if the oracle goes quiet.
- **Hosts cannot bet** on their own camera.
- **Geofence.** The site hides cameras in the viewer's own country (from the browser time zone, no IP lookup), so nobody bets on the road outside their window.
- **Known limits.** A single oracle still decides. Multiple independent oracles, staked challenges and attested counting are on the roadmap.

## Tech stack

| Layer | Technology | Where | What for |
| --- | --- | --- | --- |
| Smart contract | Rust 1.89, **Anchor 1.2.2** | [`programs/crossline`](programs/crossline) | Escrow, rounds, payouts, fee split, agent allowances |
| Program tests | **LiteSVM** | [`tests/flow.rs`](programs/crossline/tests/flow.rs) | 13 tests of the full round flow in an in-process VM |
| Client | **Codama**, **@solana/kit 8** | [`client/`](client) | Typed client generated from the IDL, odds math, PDAs; shared by app, oracle, worker and agent |
| Oracle | TypeScript on **Node.js 24** (`tsx`) | [`oracle/`](oracle) | Round loop, settlement, batch payouts, round closing, publishing |
| Video | **ffmpeg** (`ffmpeg-static`) | [`oracle/src/frames.ts`](oracle/src/frames.ts) | Decodes HLS streams and clips into frames |
| Vision | **YOLOX-tiny / nano / S**, **ONNX Runtime** | [`detect-yolox.ts`](oracle/src/detect-yolox.ts) | Vehicle detection, 8 frames a second on a CPU |
| Night vision | Background subtraction (own code) | [`detect-night.ts`](oracle/src/detect-night.ts) | Vehicles in dark frames |
| Counting | Own deterministic tracker | [`client/src/counting.ts`](client/src/counting.ts) | Line-crossing count, identical in the oracle and the browser |
| Live count | Server-Sent Events, Cloudflare quick tunnel or SSH tunnel (localhost.run) | [`show-feed.ts`](oracle/src/show-feed.ts) | The counter on screen as it happens |
| Blink and API | **Cloudflare Workers** (Wrangler), Solana Actions | [`blink/`](blink) | Bet from a link, `/api/markets`, daily faucet |
| Agent | TypeScript, quarter-Kelly value model | [`agent/`](agent) | Budgeted bets, backtest |
| Web app | **React 19**, **Vite 8**, React Router, SWR, **hls.js** | [`app/`](app) | Every page; video playback |
| Wallets | **Wallet Standard** via `@solana/kit-plugin-wallet`, `@solana/react` | [`wallet-client.ts`](app/src/wallet-client.ts) | Phantom, Backpack, Solflare and other wallets |
| In the browser | Web Audio, Canvas, web app manifest | [`app/src`](app/src) | Game sounds, the win card image, install to the home screen |
| RPC | **Helius** devnet (oracle, bots, worker), public devnet (site, with retries) | `.env` | Reliable transactions under load |
| Open data | GitHub `evidence` branch, SHA-256 on-chain | [`evidence`](https://github.com/hsankc/Cross-line/tree/evidence) | History, evidence, leaderboard, service addresses |
| Hosting | **GitHub Pages**, GitHub Actions | [`.github/workflows`](.github/workflows) | Builds and publishes the app on every push |

## Roadmap

```mermaid
flowchart LR
    P0["Phase 0<br/>Working product<br/>✅ now"] --> P1["Phase 1<br/>Always on"] --> P2["Phase 2<br/>Social and agents"] --> P3["Phase 3<br/>Stronger trust"] --> P4["Phase 4<br/>More markets"] --> P5["Phase 5<br/>Mainnet"] --> P6["Phase 6<br/>Data network"]
```

### Phase 0: working product ✅ (December 2026)

- [x] `crossline` program: escrow, three-way markets, settlement, voids, expiry, batch payouts, round closing, price protection, agent allowances; 13 LiteSVM tests
- [x] Real-time vehicle counting with YOLOX-tiny, a night detector and hand-drawn counting lines; evidence hash on-chain, browser recount
- [x] Web app with live odds, proofs, cameras, leaderboard, stats, agents and hosting, in English and Turkish
- [x] Bets from a link (Solana Actions), budgeted agents, open market data, a daily faucet
- [x] More than 880 rounds settled on devnet

**Honest status:** everything runs on the founder's PC. When that machine is off, no new rounds open; the site, history, proofs and stats stay online.

### Phase 1: always on (first month)

- [ ] Move the oracle, worker and agent to a server so rounds run 24/7 (scripts ready in [`scripts/server`](scripts/server))
- [ ] Deploy the Blink worker to Cloudflare for a stable address, and register the Action so it unfurls on X
- [ ] A GPU for bigger models (YOLOX-S/M): better counts at night and in rain
- [ ] Health checks per camera, automatic restarts and a public status page
- [ ] 50+ cameras in more countries, onboarded through the host page

### Phase 2: social and agents

- [ ] A Telegram bot that posts every round with its Blink, and results to group chats
- [ ] An agent SDK and API: open rounds, live counts and history as JSON and SSE
- [ ] An agent leaderboard next to the human one, with per-agent stats
- [ ] Copy trading: follow a wallet or an agent with your own capped allowance

### Phase 3: stronger trust

- [ ] Several independent oracles count the same window; the program settles on k-of-n agreement
- [ ] Staked challenges: anyone can bond SOL to dispute a count, and a wrong oracle is slashed
- [ ] Host bonds and slashing for misbehaving camera hosts
- [ ] Evidence on permanent storage (Arweave or IPFS)
- [ ] Counting in a trusted execution environment, and later zero-knowledge proofs of the count

### Phase 4: more markets

- [ ] Longer counting windows and exact-count markets, which also fix the Under bias
- [ ] Multi-round and parallel markets (one per camera), private rooms for friends
- [ ] Other countable events: pedestrians, cyclists, ships in a port, planes landing

### Phase 5: mainnet

- [ ] Independent security audit of the program
- [ ] USDC stakes next to SOL
- [ ] Legal review per market; real-money play only where it is allowed, otherwise a free-to-play points mode
- [ ] Multisig upgrade authority and treasury

### Phase 6: traffic data network

- [ ] Verified vehicle counts as an open feed and a paid API for cities, researchers and logistics
- [ ] A camera-host marketplace: hosts earn from rounds and from the data their cameras produce
- [ ] Sponsored cameras and city partnerships

## Run it locally

Rust **1.89** (`rust-toolchain.toml`), Solana CLI **4.3**, Anchor CLI **1.2.2**, Node.js **24**.

```sh
anchor build && cargo test -p crossline        # program + 13 LiteSVM tests
npm install
npm run client:gen                             # Codama client from idl/crossline.json
npm test -w client                             # odds math tests
npm run dev                                    # app at http://localhost:5173/Cross-line/  (add ?mock=1 for sample data)
npm run blink:dev                              # Blink worker at http://localhost:8787
```

To play on devnet, switch a Wallet Standard wallet (Phantom, Backpack, Solflare) to **Devnet** and take 0.2 test SOL from the drop next to the wallet button, or from the [Solana Devnet Faucet](https://faucet.solana.com/).

### Repository layout

```text
.
├── programs/crossline/   Anchor program and LiteSVM tests
├── client/               Codama client on @solana/kit, odds math, PDAs, shared vehicle counter
├── oracle/               Round loops (live and replay), vision, settlement, batch payouts, history, leaderboard, devnet scripts
├── blink/                Cloudflare Worker: Solana Action, /api/markets, faucet
├── agent/                Allowance CLI, the example value agent, its model and backtest
├── app/                  React + Vite web app: every page, the replay clips and their evidence
├── collab/streams.json   The 18 cameras: stream, region of interest and counting line
├── eval/                 Counting accuracy and speed reports
├── idl/                  Anchor IDL used by Codama
├── scripts/              Show switch (live / replay), devnet deploy, server setup
└── docs/                 Architecture, runbook, server guide, images
```

## Operating it on devnet

The operator keypair comes from `KEYPAIR` or `~/.config/solana/id.json`, the RPC from `RPC_URL` in the git-ignored `.env`. Keypairs live only in the git-ignored `keys/` folder. Restarts and troubleshooting are in [`docs/RUNBOOK.md`](docs/RUNBOOK.md).

```sh
bash scripts/show.sh live                                       # live cameras: oracle (YOLOX-tiny, 8 fps) + demo bots
bash scripts/show.sh replay                                     # recorded clips instead
npx tsx oracle/src/blink-host.ts                                # Blink worker + public tunnel, address published for the app
CLUSTER=devnet npm -w oracle run setup -- --live-video-only     # config + cameras, idempotent
CLUSTER=devnet npm -w oracle run payout:sweep                   # pay any older unpaid bets and close rounds
CLUSTER=devnet npx tsx oracle/src/e2e-devnet.ts                 # one full round with signatures
```

To deploy the Blink to Cloudflare: `npx wrangler login`, `npx wrangler secret put RPC_URL`, then `npm -w blink run deploy`.

<details>
<summary><b>Live count feed and tunnel</b></summary>

The oracle serves a read-only Server-Sent-Events feed on `127.0.0.1:8787`: `/events` for the live count, `/state` for the latest round and count. To let browsers reach it, `--tunnel cloudflared` (or `ssh`) starts one outbound tunnel to that single port and writes its public address to `live/endpoint.json` on the `evidence` branch. The tunnel exposes only that port: no other port, keys or files. If the feed is unavailable, the site hides the live number and shows the result from the chain.

On networks that allow only one tunnel per address (localhost.run gives one address per IP), `TUNNEL=ssh BLINK_PROXY=1 bash scripts/show.sh live` passes every request other than `/events` and `/state` on to the local Blink worker, so one tunnel serves both; run `blink-host.ts --tunnel none` beside it.

</details>

<details>
<summary><b>Cameras (18)</b></summary>

Registered on devnet under the operator wallet, each with a counting line drawn by hand. Attribution: **Louisiana DOTD · 511LA** and **Pemerintah Kota Yogyakarta · cctv.jogjakota.go.id**.

| id | Camera | City | Country |
| --- | --- | --- | --- |
| `la-us61-goodwood` | US 61 at Goodwood Blvd | Baton Rouge | US |
| `la-i10-highland` | I-10 at Highland Rd | Baton Rouge | US |
| `la-i20-barksdale` | I-20 at Barksdale Avenue | Bossier City | US |
| `la-i10-split` | I-10 at I-10/I-12 Split | Baton Rouge | US |
| `la-i10-la73` | I-10 at LA 73 | Prairieville | US |
| `la-i10-la30` | I-10 at LA 30 | Gonzales | US |
| `la-i110-florida` | I-110 at Florida St | Baton Rouge | US |
| `id-yogya-kyaimojo` | Simpang Kiai Mojo | Yogyakarta | ID |
| `id-yogya-gambiran` | Simpang Gambiran, Jl. Veteran | Yogyakarta | ID |
| `id-yogya-glagahsari` | Simpang Glagahsari | Yogyakarta | ID |
| `id-yogya-pingit` | Simpang Pingit, Jl. Tentara Pelajar | Yogyakarta | ID |
| `id-yogya-wirosaban` | Simpang Wirosaban | Yogyakarta | ID |
| `id-yogya-joktengwetan` | Simpang Jokteng Wetan | Yogyakarta | ID |
| `id-yogya-demangan` | Simpang Demangan | Yogyakarta | ID |
| `id-yogya-gondomanan` | Simpang Gondomanan | Yogyakarta | ID |
| `id-yogya-terban` | Simpang Terban | Yogyakarta | ID |
| `id-yogya-tegalgendu` | Simpang Tegalgendu | Yogyakarta | ID |
| `id-yogya-pasargading` | Simpang Pasar Gading | Yogyakarta | ID |

</details>

## Credits and disclaimer

- Live video and camera names: Louisiana Department of Transportation and Development via [511LA](https://511la.org/), and Pemerintah Kota Yogyakarta via [cctv.jogjakota.go.id](https://cctv.jogjakota.go.id/).
- Replay clips from Wikimedia Commons: Macedonia Square, Sofia (Bin im Garten, CC BY-SA 3.0); Autobahn, Augsburg (Sillerkiil, CC0); M62 motorway, Liverpool (Rept0n1x, CC BY-SA 3.0); city street, Qom (Mostafameraji, CC BY-SA 4.0). Source links are in [`app/public/clips/world.json`](app/public/clips/world.json). Further clips from [Pexels](https://www.pexels.com/license/) (free licence).
- YOLOX by Megvii (Apache-2.0). Anchor, `@solana/kit`, Codama, LiteSVM, ONNX Runtime, ffmpeg, Wrangler, React, Vite and hls.js are open-source dependencies.
- Code written with the AI coding agents Claude (lead) and Codex (builder), directed by the project owner (see [`AGENTS.md`](AGENTS.md)).

Crossline is a **DEMO** on Solana devnet with test SOL only. It does not operate a gambling service or offer real-money wagering, which is regulated.

<p align="center">
  <img src="docs/images/logo.png" alt="Crossline logo" width="120"><br>
  <sub>MIT License. Built solo by Hasan Kaşıkcı.</sub>
</p>
