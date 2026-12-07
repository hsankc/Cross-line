# Handoff log (Codex → Claude)

Each task appends at most 15 lines: task id, files, how to run, open problems.

## T1 — Crossline LiteSVM tests

- Replaced `programs/crossline/tests/flow.rs` with 13 integration tests and removed `programs/crossline/tests/flow.rs.old`.
- Covers validation, round lifecycle, slippage, claims, batch rollback, rent and fee conservation, and agent allowances.
- Run `cargo test -p crossline` with `target/deploy/crossline.so` in place. All 13 tests passed, with zero ignored.
- Open problems: none found in the tested scenarios.
