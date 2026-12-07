# Agents

Crossline v2 is built for the Solana Perps and Prediction Markets hackathon (December 2026) by two AI agents directed by the owner. The first commit is the Dev3pack version (27–29 Nov 2026); everything after it is hackathon work.

- **Claude (lead):** architecture, the Solana program (`programs/crossline`), anything that moves money or signs, oracle settlement, reviews every change.
- **Codex (builder):** tests, UI, styling, scripts, docs, one task at a time, exactly as its spec in `collab/tasks/` says.
- **Owner (human):** product decisions, accounts, deploys to external services, demo video.

Rules:
1. Do only your task. Stay inside this repo. No global installs. Dependencies are in `node_modules` and `~/.cargo`; if one is missing, write it in HANDOFF and stop.
2. Never put secrets or keypairs in files. Never read or print `.env` or `keys/`. Never commit, push or deploy.
3. Never invent signatures, proofs or "verified" states. This is a DEMO on devnet with test SOL only; label it DEMO in UI and code.
4. Do not edit `programs/crossline/src/`, `client/gen/` (generated), `idl/`, `oracle/src/chain.ts` or `oracle/src/live-video.ts` (lead-owned) unless the task says so. If you find a bug there, describe it in HANDOFF instead of fixing it.
5. When done, append at most 15 lines to `collab/HANDOFF.md`: task id, files, how to run, open problems.

Facts: Program `crossline`, id `B6hniv7UgqUtVRVRqrm1dsp6ZRrohoVdGg1z9BUPDKo5` (Anchor 1.2.2, devnet). TS client: `client/` (Codama, @solana/kit 8). Round lifecycle: `create_round` → `place_bet` / `place_bet_for` → `settle_round` → (challenge window) → `payout_batch` → `close_round`.
