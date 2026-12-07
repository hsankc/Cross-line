// The agent's model (pure, no I/O): estimate each side's probability from the camera's past
// counts, compare it with the market price, and size a bet with fractional Kelly.
import { currentMultipliers, impliedProbabilities, quote, type OddsSide, type Pools } from '../client/src/odds.ts';

export interface PastRound { cam: string; count: number | null }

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
 * P(under / range / over) for a range [lo, hi] from past counts of this camera
 * (all cameras when it has fewer than `minSamples`), with add-one smoothing so a
 * side never seen still gets a small chance.
 */
export function modelProbabilities(history: PastRound[], cam: string, lo: number, hi: number, minSamples = 8) {
  const counted = history.filter((r): r is PastRound & { count: number } => r.count !== null);
  const own = counted.filter(r => r.cam === cam);
  const sample = own.length >= minSamples ? own : counted;
  const hits = { under: 1, range: 1, over: 1 };
  for (const { count } of sample) {
    if (count < lo) hits.under++;
    else if (count <= hi) hits.range++;
    else hits.over++;
  }
  const n = hits.under + hits.range + hits.over;
  return {
    probs: { under: hits.under / n, range: hits.range / n, over: hits.over / n } as Record<OddsSide, number>,
    samples: sample.length,
    source: sample === own ? 'camera' as const : 'all cameras' as const,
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
