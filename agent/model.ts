// The agent's model (pure, no I/O): estimate each side's probability from the camera's past
// counts, compare it with the market price, and size a bet with fractional Kelly.
import { currentMultipliers, impliedProbabilities, quote, type OddsSide, type Pools } from '../client/src/odds.ts';

export interface PastRound { cam: string; count: number | null; win?: OddsSide | null }

export interface Decision {
  side: OddsSide;
  /** Model probability that `side` wins. */
  p: number;
  /** Market (pool share) probability, undefined while the side is empty. */
  market?: number;
  /** Payout multiplier after our own stake. */
  multiplier: number;
  /** Expected profit per 1 SOL staked: p * multiplier - 1. */
  edge: number;
  stake: bigint;
  minPayout: bigint;
}

const SIDES: OddsSide[] = ['under', 'range', 'over'];

/**
 * P(under / range / over) for a range [lo, hi]: the camera's last `recent` counts placed
 * against this range, shrunk towards the overall win rates of past markets with weight
 * `priorWeight` (add-one smoothed). Traffic changes through the day, so recent counts say
 * more than the whole history; the win rates correct for a range rule that favours a side.
 * Defaults chosen on the first version's archive (see agent/backtest.ts): recent 6, weight 3.
 */
export function modelProbabilities(history: PastRound[], cam: string, lo: number, hi: number, opts: { recent?: number; priorWeight?: number } = {}) {
  const recent = opts.recent ?? 6;
  const weight = opts.priorWeight ?? 3;
  const own = history.filter((r): r is PastRound & { count: number } => r.count !== null && r.cam === cam).slice(-recent);
  const base = { under: 1, range: 1, over: 1 };
  for (const r of history) if (r.win) base[r.win]++;
  const baseTotal = base.under + base.range + base.over;
  const hits = { under: 0, range: 0, over: 0 };
  for (const { count } of own) {
    if (count < lo) hits.under++;
    else if (count <= hi) hits.range++;
    else hits.over++;
  }
  const n = own.length + weight;
  const prob = (s: OddsSide) => (hits[s] + (weight * base[s]) / baseTotal) / n;
  return {
    probs: { under: prob('under'), range: prob('range'), over: prob('over') } as Record<OddsSide, number>,
    samples: own.length,
    source: own.length ? 'camera' as const : 'base rates' as const,
  };
}

/**
 * The side with the best edge, sized at `kellyFraction` of the Kelly stake and capped by
 * `cap` and `budget`. Undefined when no side clears `minEdge`.
 */
export function decide(
  pools: Pools, probs: Record<OddsSide, number>, feeBps: number,
  opts: { cap: bigint; budget: bigint; minEdge?: number; kellyFraction?: number; minStake?: bigint },
): Decision | undefined {
  const minEdge = opts.minEdge ?? 0.1;
  const kellyFraction = opts.kellyFraction ?? 0.25;
  const minStake = opts.minStake ?? 1_000_000n;
  const market = impliedProbabilities(pools);
  let best: Decision | undefined;
  for (const side of SIDES) {
    const p = probs[side];
    // Price a minimum stake first, then size, then re-price the actual stake.
    const probe = quote(pools, side, minStake, feeBps);
    const m = probe.multiplier;
    if (m <= 1) continue;
    const kelly = (p * m - 1) / (m - 1);
    if (kelly <= 0) continue;
    const limit = opts.cap < opts.budget ? opts.cap : opts.budget;
    let stake = BigInt(Math.floor(Number(opts.budget) * kelly * kellyFraction));
    if (stake > limit) stake = limit;
    if (stake < minStake) stake = minStake <= limit ? minStake : 0n;
    if (stake === 0n) continue;
    const q = quote(pools, side, stake, feeBps);
    const edge = p * q.multiplier - 1;
    if (edge < minEdge) continue;
    if (!best || edge > best.edge) {
      best = { side, p, market: market?.[side], multiplier: q.multiplier, edge, stake, minPayout: q.minPayout };
    }
  }
  return best;
}

export { currentMultipliers };
