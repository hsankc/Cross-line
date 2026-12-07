// Backtest of the agent's model on recorded markets (no network, no keys).
// Walks the rounds in the order they closed. For each one the model sees only rounds that
// closed earlier, decides with the pools at close, and is paid with the program's payout math
// (its own stake joins the pool). Also scores the model's and the crowd's probabilities.
// Usage: npx tsx agent/backtest.ts [app/public/data/dev3pack-rounds.json] [--min-edge 0.1] [--md]
import { readFileSync } from 'node:fs';
import { quote, type OddsSide, type Pools } from '../client/src/odds.ts';
import { decide, modelProbabilities, type PastRound } from './model.ts';

interface Rec extends PastRound { id: number; lo: number; hi: number; win: OddsSide | null; pools: [number, number, number]; closedAt: number }

const arg = (name: string, fallback: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const file = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : 'app/public/data/dev3pack-rounds.json';
const MIN_EDGE = Number(arg('min-edge', '0.1'));
const FEE_BPS = 200;
const SOL = 1_000_000_000n;
const CAP = SOL / 50n;          // 0.02 SOL per bet, as in the demo allowance
const BUDGET = SOL;             // sizing budget (Kelly fraction of 1 SOL)
const FLAT = SOL / 100n;        // 0.01 SOL for the baseline strategies
const SIDES: OddsSide[] = ['under', 'range', 'over'];

const data = JSON.parse(readFileSync(file, 'utf8')) as { rounds: Rec[] };
const rounds = [...data.rounds].sort((a, b) => a.closedAt - b.closedAt || a.id - b.id);
const poolsOf = (r: Rec): Pools => ({ under: BigInt(r.pools[0]), range: BigInt(r.pools[1]), over: BigInt(r.pools[2]) });

/** Net result in lamports of staking `amount` on `side` with the pools at close. */
function settle(r: Rec, side: OddsSide, amount: bigint): bigint {
  const q = quote(poolsOf(r), side, amount, FEE_BPS);
  return r.win === side ? q.payout - amount : -amount;
}

type Book = { bets: number; wins: number; staked: bigint; net: bigint };
const book = (): Book => ({ bets: 0, wins: 0, staked: 0n, net: 0n });
const books = { agent: book(), favourite: book(), range: book(), underdog: book() };
const add = (b: Book, r: Rec, side: OddsSide, amount: bigint) => {
  b.bets++; b.staked += amount; b.net += settle(r, side, amount); if (r.win === side) b.wins++;
};

let brierModel = 0, brierMarket = 0, brierUniform = 0, scored = 0;
const outcomes = { under: 0, range: 0, over: 0 };
const seen: Rec[] = [];
for (const r of rounds) {
  if (r.win) {
    outcomes[r.win]++;
    const model = modelProbabilities(seen, r.cam, r.lo, r.hi);
    const total = r.pools[0] + r.pools[1] + r.pools[2];
    if (total > 0) {
      const market = { under: r.pools[0] / total, range: r.pools[1] / total, over: r.pools[2] / total };
      for (const s of SIDES) {
        const y = r.win === s ? 1 : 0;
        brierModel += (model.probs[s] - y) ** 2;
        brierMarket += (market[s] - y) ** 2;
        brierUniform += (1 / 3 - y) ** 2;
      }
      scored++;
    }
    const d = decide(poolsOf(r), model.probs, FEE_BPS, { cap: CAP, budget: BUDGET, minEdge: MIN_EDGE });
    if (d) add(books.agent, r, d.side, d.stake);
    if (total > 0) {
      const ranked = SIDES.filter((_, i) => r.pools[i] > 0).sort((a, b) => r.pools[SIDES.indexOf(b)] - r.pools[SIDES.indexOf(a)]);
      add(books.favourite, r, ranked[0], FLAT);
      add(books.underdog, r, ranked.at(-1)!, FLAT);
    }
    add(books.range, r, 'range', FLAT);
  }
  seen.push(r);
}

const sol = (l: bigint) => (Number(l) / 1e9).toFixed(3);
const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
const settledCount = outcomes.under + outcomes.range + outcomes.over;
const md = process.argv.includes('--md');
const line = (cells: string[]) => console.log(md ? `| ${cells.join(' | ')} |` : cells.join('\t'));

console.log(`${file}: ${rounds.length} rounds, ${settledCount} settled; outcomes under ${pct(outcomes.under / settledCount)}, range ${pct(outcomes.range / settledCount)}, over ${pct(outcomes.over / settledCount)}`);
console.log(`Brier score (lower is better) over ${scored} settled rounds with stakes: model ${(brierModel / scored).toFixed(3)}, crowd (pool shares) ${(brierMarket / scored).toFixed(3)}, uniform 1/3 ${(brierUniform / scored).toFixed(3)}\n`);
line(['Strategy', 'Bets', 'Hit rate', 'Staked (SOL)', 'Net (SOL)', 'Return on stake']);
if (md) line(['---', '---:', '---:', '---:', '---:', '---:']);
const names: Record<keyof typeof books, string> = {
  agent: `Agent (model, edge ≥ ${pct(MIN_EDGE)}, ¼ Kelly, cap 0.02)`,
  favourite: 'Always the favourite, 0.01',
  range: 'Always Range, 0.01',
  underdog: 'Always the longest shot, 0.01',
};
for (const [k, b] of Object.entries(books) as [keyof typeof books, Book][]) {
  line([names[k], String(b.bets), b.bets ? pct(b.wins / b.bets) : '—', sol(b.staked), `${b.net >= 0n ? '+' : ''}${sol(b.net)}`, b.staked ? pct(Number(b.net) / Number(b.staked)) : '—']);
}
