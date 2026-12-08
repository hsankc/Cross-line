import useSWR from 'swr';
import { EVIDENCE_BASE } from './media';
import { parseMarketHistory, type MarketHistory, type MarketRound } from './statsData';

export const historyUrl = `${EVIDENCE_BASE}market/history.json`;
/** Our own wallets (demo bots, the example agent, the oracle, the faucet), left out of the player count. */
const demoWalletsUrl = `${import.meta.env.BASE_URL}data/demo-wallets.json`;

export async function fetchHistory(url: string): Promise<MarketHistory | null> {
  // raw.githubusercontent.com caches for minutes; a per-minute query keeps the live history fresh.
  const response = await fetch(url.startsWith('http') ? `${url}?t=${Math.floor(Date.now() / 60000)}` : url, { cache: 'no-store' });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Market history HTTP ${response.status}`);
  return parseMarketHistory(await response.json());
}

export type DemoKind = 'bot' | 'agent' | 'team';

async function fetchDemoWallets(url: string): Promise<Map<string, DemoKind>> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Demo wallets HTTP ${response.status}`);
  const list = (await response.json()) as { wallets?: { address?: unknown; kind?: unknown }[] };
  return new Map((list.wallets ?? []).flatMap((w) => (typeof w.address === 'string'
    ? [[w.address, w.kind === 'bot' || w.kind === 'agent' ? w.kind : 'team'] as const] : [])));
}

/** Our own wallets by address: demo bots, the example agent (and its owner) and team wallets. */
export function useDemoWallets() {
  return useSWR(demoWalletsUrl, fetchDemoWallets, { revalidateOnFocus: false }).data;
}

export interface PlayerCount {
  /** Distinct outside wallets that placed at least one bet. */
  wallets: number;
  /** Their bets (a wallet can bet on more than one side of a round). */
  bets: number;
  /** Rounds that list their bettors: counting starts at the first of them. */
  rounds: number;
  since: number | null;
}

/** Counts outside players in the rounds that list their bettors. Our own wallets are left out. */
export function countPlayers(rounds: readonly MarketRound[], ours: { has(address: string): boolean }): PlayerCount {
  const wallets = new Set<string>();
  let bets = 0;
  let counted = 0;
  let since: number | null = null;
  for (const round of rounds) {
    if (!round.owners) continue;
    counted++;
    since = since === null ? round.closedAt : Math.min(since, round.closedAt);
    for (const owner of round.owners) {
      if (ours.has(owner)) continue;
      wallets.add(owner);
      bets++;
    }
  }
  return { wallets: wallets.size, bets, rounds: counted, since };
}

/** Real players on this program, from the open market history; undefined until both files load. */
export function usePlayers(): PlayerCount | undefined {
  const history = useSWR(historyUrl, fetchHistory, { refreshInterval: 60_000 });
  const ours = useDemoWallets();
  if (!history.data || !ours) return undefined;
  return countPlayers(history.data.rounds, ours);
}
