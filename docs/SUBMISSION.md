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
- **Open data.** Every resolved market (range, count, winner, pools) is published as JSON. The 1,087 rounds of the first version were read back from devnet into the same format. A stats page shows calibration and what the data taught us. Under won 45% of rounds, because 30-second counts are small, and the bot-driven crowd did not price that in.
- **Agents with budgets.** An owner locks SOL in an `Allowance` with a per-bet cap and an expiry, from the web app or the CLI. An agent key bets from it, the position and the winnings stay with the owner, and the owner can revoke at any time. An example agent trades with a value model built on the open data. In a no-look-ahead replay on the archive it beat a flat one-third forecast (Brier 0.572 vs 0.667) and returned +77% of the amount staked over 447 bets. This is in-sample and the counterparties were random demo bots. The `/agents` page shows the example agent running now, read from its allowance on-chain, and its bets are tagged in the live feed.
- **Easy to try.** Any connected wallet can take 0.2 test SOL once a day from a faucet button under the header. A winning bet can be shared as an image. The site installs on a phone's home screen. The home page counts the outside wallets that have bet, with our own bots, agent and faucet left out.

Who it is for: players who want a market they can watch resolve in a minute, priced by other players rather than a house; camera owners, who earn 20% of the fee of every round their camera runs; builders, who get every market as public JSON and every bet as a program call they can put in a post or a bot.

## What was built during this hackathon

Crossline was first built as a 48-hour prototype (27–29 November 2026), in github.com/hsankc/traffic-bet. The new repository starts with one import commit of that code. Everything after it was built for this hackathon:

- the `crossline` program, rewritten with a new ID, and 13 LiteSVM tests;
- the odds module and price protection;
- the Blink worker and the `/api/markets` endpoint;
- market history publishing and the stats page;
- allowances, the `/agents` page, the agent, its model and the backtest;
- the first version's archive import and the findings on `/stats`;
- moving the oracle to batch payouts and round closing;
- the faucet, the win card, the phone install, the real player count;
- a new home page that opens on the live round, and a shorter menu.

The vision pipeline, the cameras and most of the web app come from the prototype.

## Status

The program, Blink, agent, open data and faucet run on devnet around the clock. Rounds currently use the replay show (recorded clips counted offline, labelled DEMO). The 18 live cameras with YOLOX counting from the first version need more bandwidth than the operator's connection; they return when the oracle runs on a server.

## Solana usage

Program-owned escrow for every stake and every agent budget. PDAs for config, cameras, rounds, bets and allowances. On-chain clock for cutoffs and deadlines. Atomic batch payouts. Account closing so no rent stays locked. Solana Actions for bets from social posts. `@solana/kit` and a Codama-generated client are shared by the app, oracle, Blink and agent.

## Links

- Repository: https://github.com/hsankc/Cross-line
- Live app: https://hsankc.github.io/Cross-line/
- Program (devnet): https://explorer.solana.com/address/B6hniv7UgqUtVRVRqrm1dsp6ZRrohoVdGg1z9BUPDKo5?cluster=devnet
- Previous version (prototype): https://github.com/hsankc/traffic-bet

## Team

Hasan Kaşıkcı (solo). Code written with Claude Code and Codex as coding agents (see AGENTS.md).
