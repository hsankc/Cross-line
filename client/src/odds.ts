// Live odds of a Crossline round, computed exactly like the program does
// (programs/crossline/src/state.rs: fee_if, payout_if). Shared by the web app,
// the Blink server and the agent. All amounts are lamports (bigint).

export type Pools = { under: bigint; range: bigint; over: bigint };
export type OddsSide = keyof Pools;
export const ODDS_SIDES: OddsSide[] = ['under', 'range', 'over'];

const BPS = 10_000n;

export const totalOf = (p: Pools) => p.under + p.range + p.over;

/** Fee if `side` won with these pools: only when there are both winners and losers. */
export function feeIf(p: Pools, side: OddsSide, feeBps: number): bigint {
  const total = totalOf(p);
  const pool = p[side];
  if (pool === 0n || pool === total) return 0n;
  return (total * BigInt(feeBps)) / BPS;
}

/** What `position` lamports on `side` receive if the round settled now on `side` (rounded down). */
export function payoutIf(p: Pools, side: OddsSide, position: bigint, feeBps: number): bigint {
  const pool = p[side];
  if (pool === 0n) return position;
  return (position * (totalOf(p) - feeIf(p, side, feeBps))) / pool;
}

export const withStake = (p: Pools, side: OddsSide, amount: bigint): Pools => ({ ...p, [side]: p[side] + amount });

export interface Quote {
  /** Pools after the stake. */
  pools: Pools;
  /** Payout of the whole position if `side` won now. */
  payout: bigint;
  /** payout / position. */
  multiplier: number;
  /** Least payout accepted on chain (`min_payout`) with the given tolerance. */
  minPayout: bigint;
}

/**
 * Quote for adding `amount` to a position of `existing` on `side`.
 * `toleranceBps` is how much worse the payout may get (other bets on the same
 * side landing first) before the program rejects the bet.
 */
export function quote(p: Pools, side: OddsSide, amount: bigint, feeBps: number, existing = 0n, toleranceBps = 1_000): Quote {
  const pools = withStake(p, side, amount);
  const position = existing + amount;
  const payout = payoutIf(pools, side, position, feeBps);
  const multiplier = position > 0n ? Number(payout) / Number(position) : 0;
  const minPayout = (payout * (BPS - BigInt(toleranceBps))) / BPS;
  return { pools, payout, multiplier, minPayout };
}

/**
 * Implied probability of each side: its share of the pool (what the crowd's
 * money says). Undefined while the pool is empty.
 */
export function impliedProbabilities(p: Pools): Record<OddsSide, number> | undefined {
  const total = totalOf(p);
  if (total === 0n) return undefined;
  const t = Number(total);
  return { under: Number(p.under) / t, range: Number(p.range) / t, over: Number(p.over) / t };
}

/** Multiplier for a minimum stake on each side right now (undefined for an empty side). */
export function currentMultipliers(p: Pools, feeBps: number): Record<OddsSide, number | undefined> {
  const one = 1_000_000n; // 0.001 SOL, the minimum stake
  return Object.fromEntries(ODDS_SIDES.map(side => [
    side, p[side] === 0n ? undefined : quote(p, side, one, feeBps).multiplier,
  ])) as Record<OddsSide, number | undefined>;
}
