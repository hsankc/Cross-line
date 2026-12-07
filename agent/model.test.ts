import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decide, modelProbabilities } from './model.ts';

const SOL = 1_000_000_000n;
const past = (cam: string, counts: (number | null)[]) => counts.map(count => ({ cam, count }));

test('model uses the camera history with add-one smoothing, else all cameras', () => {
  const history = [...past('a', [5, 6, 6, 7, 7, 7, 8, 9, null]), ...past('b', [20, 21])];
  const m = modelProbabilities(history, 'a', 6, 7);
  assert.equal(m.source, 'camera');
  assert.equal(m.samples, 8);
  // under: 5 -> 1+1, range: 6,6,7,7,7 -> 5+1, over: 8,9 -> 2+1; n = 11
  assert.deepEqual(m.probs, { under: 2 / 11, range: 6 / 11, over: 3 / 11 });
  assert.equal(modelProbabilities(history, 'b', 6, 7).source, 'all cameras');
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
