import assert from 'node:assert/strict';
import { test } from 'node:test';
import { currentMultipliers, feeIf, impliedProbabilities, payoutIf, quote, type Pools } from '../src/odds.ts';

const SOL = 1_000_000_000n;
const pools: Pools = { under: 2n * SOL, range: 1n * SOL, over: 1n * SOL };

test('fee only when there are winners and losers', () => {
  assert.equal(feeIf(pools, 'range', 200), (4n * SOL * 200n) / 10_000n);
  assert.equal(feeIf({ under: SOL, range: 0n, over: 0n }, 'under', 200), 0n);
  assert.equal(feeIf({ under: SOL, range: 0n, over: 0n }, 'range', 200), 0n);
});

test('payout mirrors the program: pro rata of (total - fee), rounded down', () => {
  // total 4, fee 0.08, distributable 3.92; 1 SOL of a 1 SOL pool takes all of it.
  assert.equal(payoutIf(pools, 'range', SOL, 200), 3_920_000_000n);
  assert.equal(payoutIf(pools, 'under', SOL, 200), 1_960_000_000n);
  // Nobody on the side: refund.
  assert.equal(payoutIf({ under: SOL, range: 0n, over: 0n }, 'range', 5n, 200), 5n);
  // Rounds down.
  assert.equal(payoutIf({ under: 3n, range: 1n, over: 0n }, 'under', 1n, 0), 1n);
});

test('quote includes the stake itself and a min payout with tolerance', () => {
  const q = quote(pools, 'range', SOL, 200);
  // pools after: 2/2/1 = 5, fee 0.1, distributable 4.9, position 1 of 2 -> 2.45
  assert.equal(q.payout, 2_450_000_000n);
  assert.equal(q.multiplier, 2.45);
  assert.equal(q.minPayout, 2_205_000_000n);
  // An existing 1 SOL position (already inside range = 1) plus 1 more: position 2 of 2 -> 4.9.
  assert.equal(quote(pools, 'range', SOL, 200, SOL).payout, 4_900_000_000n);
});

test('implied probabilities and multipliers', () => {
  assert.deepEqual(impliedProbabilities(pools), { under: 0.5, range: 0.25, over: 0.25 });
  assert.equal(impliedProbabilities({ under: 0n, range: 0n, over: 0n }), undefined);
  const m = currentMultipliers({ under: SOL, range: 0n, over: SOL }, 200);
  assert.equal(m.range, undefined);
  assert.ok(m.under! > 1.9 && m.under! < 2);
});
