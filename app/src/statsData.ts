export const MARKET_SIDES = ['under', 'range', 'over'] as const;
export type MarketSide = typeof MARKET_SIDES[number];

export interface MarketRound {
  id: number;
  cam: string;
  lo: number;
  hi: number;
  count: number | null;
  win: MarketSide | null;
  pools: [number, number, number];
  bettors: number;
  closedAt: number;
  /** Wallets that bet on the round; recorded from 8 Dec 2026 on. */
  owners?: string[];
  /** Played from a recorded clip by the replay show, not a live camera. */
  replay?: true;
}

export interface MarketHistory {
  version: 1;
  updatedAt: number;
  rounds: MarketRound[];
}

function isMarketRound(value: unknown): value is MarketRound {
  if (typeof value !== 'object' || value === null) return false;
  const round = value as Partial<MarketRound>;
  return typeof round.cam === 'string'
    && [round.id, round.lo, round.hi, round.bettors, round.closedAt].every(Number.isFinite)
    && (round.count === null || Number.isFinite(round.count))
    && (round.win === null || MARKET_SIDES.some(side => side === round.win))
    && Array.isArray(round.pools) && round.pools.length === 3
    && round.pools.every(pool => Number.isFinite(pool) && pool >= 0)
    && (round.owners === undefined || (Array.isArray(round.owners) && round.owners.every(o => typeof o === 'string')));
}

export function parseMarketHistory(value: unknown): MarketHistory {
  if (typeof value === 'object' && value !== null) {
    const history = value as Partial<MarketHistory>;
    if (history.version === 1 && Number.isFinite(history.updatedAt)
      && Array.isArray(history.rounds) && history.rounds.every(isMarketRound)) return history as MarketHistory;
  }
  throw new Error('Invalid market history');
}

export const poolTotal = (round: MarketRound) => round.pools[0] + round.pools[1] + round.pools[2];

export function winningProbability(round: MarketRound) {
  const total = poolTotal(round);
  return round.win === null || total === 0 ? null : round.pools[MARKET_SIDES.indexOf(round.win)] / total;
}

export function calibrationBins(rounds: readonly MarketRound[]) {
  const bins = Array.from({ length: 10 }, (_, i) => ({ probability: (i + 0.5) / 10, samples: 0, wins: 0 }));
  for (const round of rounds) {
    if (round.win === null) continue;
    const total = poolTotal(round);
    MARKET_SIDES.forEach((side, i) => {
      const pool = round.pools[i];
      if (pool === 0) return;
      const bin = bins[Math.min(9, Math.floor(10 * pool / total))];
      bin.samples++;
      if (side === round.win) bin.wins++;
    });
  }
  return bins.filter(bin => bin.samples >= 3).map(bin => ({ ...bin, winRate: bin.wins / bin.samples }));
}

function outcomes(rounds: readonly MarketRound[]) {
  const wins = { under: 0, range: 0, over: 0 };
  let voids = 0;
  for (const round of rounds) {
    if (round.win === null) voids++;
    else wins[round.win]++;
  }
  const settled = rounds.length - voids;
  const shares = { under: 0, range: 0, over: 0 };
  if (settled > 0) for (const side of MARKET_SIDES) shares[side] = wins[side] / settled;
  return { settled, voids, shares };
}

export function summarizeHistory(rounds: readonly MarketRound[]) {
  const volume = rounds.reduce((sum, round) => sum + poolTotal(round), 0);
  const bets = rounds.reduce((sum, round) => sum + round.bettors, 0);
  const result = outcomes(rounds);
  return {
    ...result,
    volume,
    bets,
    voidRate: rounds.length ? result.voids / rounds.length : 0,
    averagePool: rounds.length ? volume / rounds.length : 0,
  };
}

export function summarizeCameras(rounds: readonly MarketRound[]) {
  const byCamera = new Map<string, MarketRound[]>();
  for (const round of rounds) {
    const camera = byCamera.get(round.cam);
    if (camera) camera.push(round);
    else byCamera.set(round.cam, [round]);
  }
  return Array.from(byCamera, ([cam, records]) => {
    const counts = records.flatMap(round => round.win !== null && round.count !== null ? [round.count] : []);
    return {
      cam,
      rounds: records.length,
      ...outcomes(records),
      mean: counts.length ? counts.reduce((sum, count) => sum + count, 0) / counts.length : null,
      span: counts.length ? [Math.min(...counts), Math.max(...counts)] : null,
    };
  }).sort((a, b) => b.rounds - a.rounds || a.cam.localeCompare(b.cam));
}

export function latestRounds(rounds: readonly MarketRound[]) {
  return [...rounds].sort((a, b) => b.closedAt - a.closedAt || b.id - a.id).slice(0, 20);
}
