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

## U2 — Agents page and Share as Blink

- Agents: `app/src/{Agents.tsx,chain.ts,i18n.ts,main.tsx,mock.ts,pages.css,round.ts,styles.css}`. Grant expiry uses the Solana Clock sysvar. Remaining budget excludes rent.
- Blink: `app/src/{config.ts,LiveGame.tsx,GameScreen.tsx,game.css,i18n.ts}`. The live route passes the devnet Action link to the share controls.
- Run `npm -w app run dev`. Open `/Cross-line/#/agents` or use `/Cross-line/?mock=1#/agents` for the two read-only fixtures.
- `npx.cmd tsc --noEmit -p app` and `npm.cmd -w app run build` passed offline. Vite reported chunks above 500 kB.
- Browser layout, clipboard and X intent behavior, the Blink endpoint, and live devnet allowance reads and transactions were not exercised.

## U3 — Landing: four ways in

- `app/src/Landing.tsx`, `app/src/i18n.ts`, and `app/src/styles.css` add the English and Turkish feature cards and links.
- `npx tsc --noEmit -p app` and `npm -w app run build` passed offline using the Windows `.cmd` launchers. Vite reported chunks above 500 kB.
- Browser rendering and link navigation were not exercised.

## U4 — Win card

- `app/src/{winCard.ts,LiveGame.tsx,gameText.ts,game.css}` add a localized 1080×1080 PNG for winning bets, using the completed round's camera when available.
- Use `npm -w app run dev`. On a winning round toast, choose Win card or Kazanç kartı. Native sharing includes the PNG and proof link. The fallback downloads the PNG and opens an X draft with the same proof link.
- `npx tsc --noEmit -p app` and `npm -w app run build` passed using the Windows `.cmd` launchers. Vite warned about chunks over 500 kB.
- PNG rendering, native share and dismissal, download, and X intent behavior were not verified in a browser.

## U5 — Install on the phone

- Updated `app/index.html` and added `app/public/manifest.webmanifest`, four PNGs in `app/public/icons/`, and `scripts/gen-icons.mjs`.
- Regenerate with `node scripts/gen-icons.mjs`. `npm -w app run build` passed using `npm.cmd`. Vite reported chunks over 500 kB.
- Verified the built manifest, `/Cross-line/` links, launch route, PNG dimensions, and maskable safe zone from the build files.
- Android and iOS installation and standalone launch were not tested.
