import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decide, modelProbabilities } from './model.ts';

const SOL = 1_000_000_000n;
const past = (cam: string, counts: (number | null)[]) => counts.map(count => ({ cam, count }));

test('model blends the recent counts of the camera with past win rates', () => {
  // Camera a: last 6 counts 6,7,7,7,8,9 against range 6-7 -> under 0, range 4, over 2.
  // Win rates of past markets: 2 under, 1 range, 0 over -> add-one 3,2,1 of 6.
  const history = [
    ...past('a', [1, 2, 6, 7, 7, 7, 8, 9]),
    { cam: 'b', count: 3, win: 'under' as const }, { cam: 'b', count: 2, win: 'under' as const }, { cam: 'b', count: 5, win: 'range' as const },
  ];
  const m = modelProbabilities(history, 'a', 6, 7);
  assert.equal(m.source, 'camera');
  assert.equal(m.samples, 6);
  const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-12, `${a} != ${b}`);
  close(m.probs.under, (0 + 3 * 3 / 6) / 9);
  close(m.probs.range, (4 + 3 * 2 / 6) / 9);
  close(m.probs.over, (2 + 3 * 1 / 6) / 9);
  close(m.probs.under + m.probs.range + m.probs.over, 1);
  // A camera with no counts yet falls back to the win rates alone.
  const fresh = modelProbabilities(history, 'z', 6, 7);
  assert.equal(fresh.source, 'base rates');
  close(fresh.probs.under, 3 / 6);
});

test('decide bets the underpriced side within cap and budget, or nothing', () => {
  const pools = { under: 3n * SOL, range: SOL / 2n, over: 3n * SOL };
  const probs = { under: 0.3, range: 0.4, over: 0.3 };
  const d = decide(pools, probs, 200, { cap: SOL / 10n, budget: SOL });
  assert.equal(d?.side, 'range');
  assert.ok(d!.stake <= SOL / 10n && d!.stake >= 1_000_000n);
  assert.ok(d!.edge > 0.1);
  assert.ok(d!.minPayout < BigInt(Math.floor(Number(d!.stake) * d!.multiplier)));
  // Fairly priced market: no bet.
  assert.equal(decide({ under: SOL, range: SOL, over: SOL }, { under: 1 / 3, range: 1 / 3, over: 1 / 3 }, 200, { cap: SOL, budget: SOL }), undefined);
});
