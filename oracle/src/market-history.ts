// Public market history (open data): one compact record per finished round, kept on the
// `evidence` branch as market/history.json. The /stats page and the agent read it to compare
// what the crowd's money said (implied probability at close) with what the camera counted.
import { RoundStatus, Side, type Round } from '@traffic-bet/client';

export const HISTORY_PATH = 'market/history.json';
const KEEP = 2000;

export interface MarketRecord {
  /** Round id. */
  id: number;
  /** Camera id (stream id, e.g. "la-i10-..."). */
  cam: string;
  lo: number;
  hi: number;
  /** Vehicles counted; null when the round was voided. */
  count: number | null;
  /** Winning side, or null for a void round. */
  win: 'under' | 'range' | 'over' | null;
  /** Pools at close in lamports: [under, range, over]. */
  pools: [number, number, number];
  bettors: number;
  /** Unix seconds when betting closed. */
  closedAt: number;
  /** Set for replay-show rounds: a recorded clip, counted before the round opened. The market itself is real. */
  replay?: true;
  /** Wallets that bet on the round (public on-chain data), read before payout closes the bets. */
  owners?: string[];
}

export interface MarketHistory {
  version: 1;
  updatedAt: number;
  rounds: MarketRecord[];
}

const sideName = (side: Side) => (side === Side.Under ? 'under' : side === Side.Range ? 'range' : 'over');

export function recordOf(round: Round, cam: string, owners?: string[]): MarketRecord {
  const settled = round.status === RoundStatus.Settled && round.winningSide.__option === 'Some';
  return {
    id: Number(round.id),
    cam,
    lo: round.rangeLo,
    hi: round.rangeHi,
    count: settled ? round.count : null,
    win: settled && round.winningSide.__option === 'Some' ? sideName(round.winningSide.value) : null,
    pools: [Number(round.poolUnder), Number(round.poolRange), Number(round.poolOver)],
    bettors: round.bettors,
    closedAt: Number(round.betsCloseAt),
    ...(owners ? { owners } : {}),
  };
}

export function parseHistory(bytes: Uint8Array | undefined): MarketHistory {
  if (bytes) {
    try {
      const parsed = JSON.parse(new TextDecoder().decode(bytes)) as MarketHistory;
      if (parsed.version === 1 && Array.isArray(parsed.rounds)) return parsed;
    } catch { /* start over */ }
  }
  return { version: 1, updatedAt: 0, rounds: [] };
}

export function addRecord(history: MarketHistory, record: MarketRecord, now: number): MarketHistory {
  const rounds = [...history.rounds.filter(r => r.id !== record.id), record]
    .sort((a, b) => a.id - b.id)
    .slice(-KEEP);
  return { version: 1, updatedAt: now, rounds };
}
