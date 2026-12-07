# Handoff log (Codex → Claude)

Each task appends at most 15 lines: task id, files, how to run, open problems.

## T1 — Crossline LiteSVM tests

- Replaced `programs/crossline/tests/flow.rs` with 13 integration tests and removed `programs/crossline/tests/flow.rs.old`.
- Covers validation, round lifecycle, slippage, claims, batch rollback, rent and fee conservation, and agent allowances.
- Run `cargo test -p crossline` with `target/deploy/crossline.so` in place. All 13 tests passed, with zero ignored.
- Open problems: none found in the tested scenarios.

## U1 — Live odds and open market data

- Live odds, payout quote, and bilingual price protection are in `app/src/GameScreen.tsx`, `gameText.ts`, and `game.css`.
- The stats route, bilingual reports, and mobile navigation use `app/src/Stats.tsx`, `statsData.ts`, `mock.ts`, `main.tsx`, `pages.css`, `styles.css`, and `i18n.ts`.
- Run `npm -w app run dev` and open `http://localhost:5173/Cross-line/#/stats?mock=1`.
- `npm -w app run build` passed with a Vite chunk-size warning. Edge checks passed in both themes at 375 px and desktop widths, including Turkish and the game card quote and empty pool.
- Archive loading, 404, empty history, error, and a populated response were checked with intercepted responses. The live archive fetch failed in this environment. No devnet bet was submitted.
