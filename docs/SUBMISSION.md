# Crossline: submission text (Solana Perps and Prediction Markets)

## Project name

Crossline

## One-liner

A prediction market on live real-world counts, with live odds, open data, bets from a link and agents with on-chain budgets.

## Short description

Every 80 seconds a public traffic camera becomes a three-way market: how many vehicles will cross the line? Stakes sit in a Solana program, a vision oracle settles with an evidence hash, and one transaction pays every winner. Bet from the web app, from a Blink in a post, or through an agent with a capped budget.

## Long description

Crossline runs short, fast parimutuel markets on events that can be counted in the real world. Today the event is traffic. A round opens on a public camera with a range `lo–hi` set from that camera's history. Players bet Under, Range or Over for 45 seconds. A computer-vision oracle (YOLOX on the live stream) counts the vehicles that cross a line during the next 30 seconds. It then writes the count and the SHA-256 of the full evidence on-chain. After a 30-second challenge window, the program pays every bet in batches and closes the round.

For this hackathon the program was rewritten from scratch, and four pieces were added around it.

- **Market mechanics in the program.** `payout_batch` pays many bets in one atomic transaction. `close_round` splits the fee, sweeps the rounding dust and returns the rent. Every bet carries `min_payout`, so a quote you saw cannot silently get worse before your bet lands. Wallets can add to a position.
- **Live odds.** Every side shows its implied probability and multiplier. The quote uses the same integer math as the program.
- **Bet from a link.** A Cloudflare Worker serves the current round as a Solana Action, so a post on X or a Telegram message becomes a market card that a wallet can sign.
- **Open data.** Every resolved market (range, count, winner, pools) is published as JSON. A stats page shows calibration, so the market's prices and the oracle's ranges can be checked against what happened.
- **Agents with budgets.** An owner locks SOL in an `Allowance` with a per-bet cap and an expiry. An agent key bets from it, the position and the winnings stay with the owner, and the owner can revoke at any time. An example agent trades with a value model built on the open data.

## What was built during this hackathon

Crossline was first built at Dev3pack (27–29 November 2026), in github.com/hsankc/traffic-bet. The new repository starts with one import commit of that code. Everything after it was built for this hackathon:

- the `crossline` program, rewritten with a new ID, and 13 LiteSVM tests;
- the odds module and price protection;
- the Blink worker and the `/api/markets` endpoint;
- market history publishing and the stats page;
- allowances, the agent and its model;
- moving the oracle to batch payouts and round closing.

The vision pipeline, the cameras and most of the web app come from Dev3pack.

## Solana usage

Program-owned escrow for every stake and every agent budget. PDAs for config, cameras, rounds, bets and allowances. On-chain clock for cutoffs and deadlines. Atomic batch payouts. Account closing so no rent stays locked. Solana Actions for bets from social posts. `@solana/kit` and a Codama-generated client are shared by the app, oracle, Blink and agent.

## Links

- Repository: https://github.com/hsankc/Cross-line
- Live app: https://hsankc.github.io/Cross-line/
- Program (devnet): https://explorer.solana.com/address/B6hniv7UgqUtVRVRqrm1dsp6ZRrohoVdGg1z9BUPDKo5?cluster=devnet
- Previous version (Dev3pack): https://github.com/hsankc/traffic-bet

## Team

Hasan Kaşıkcı (solo). Code written with Claude Code and Codex as coding agents (see AGENTS.md).
