// Crossline value agent. DEMO: devnet, test SOL only.
//
// It bets from an on-chain allowance the owner gave it (see allowance.ts): the program caps
// each stake, stops at the expiry and books every position (and its winnings) to the owner.
// The agent key holds only a little SOL for fees; it can never move the owner's budget elsewhere.
//
// Strategy: for the open round, estimate P(under / range / over) from the camera's past counts
// (public market history), compare with the price the pool offers, and bet a quarter-Kelly
// stake on the side with the best edge, with the same 10% price protection as the web app.
//
// Usage: npx tsx agent/agent.ts --owner <owner address> [--agent keys/agent.json] [--min-edge 0.1] [--archive <file>|none] [--once]
import { readFileSync } from 'node:fs';
import { address, createClient, type Address } from '@solana/kit';
import { solanaRpc } from '@solana/kit-plugin-rpc';
import { signerFromFile } from '@solana/kit-plugin-signer';
import {
  fetchConfig, fetchMaybeAllowance, fetchMaybeBet, fetchMaybeCamera, fetchMaybeRound, findAllowancePda,
  findBetPda, findConfigPda, findRoundPda, getAllowanceSize, getPlaceBetForInstructionAsync, RoundStatus, Side, type Round,
  getCrosslineErrorMessage, type CrosslineError,
} from '../client/src/index.ts';
import { trafficStreams } from '../client/src/live-video.ts';
import { decide, modelProbabilities, type PastRound } from './model.ts';

const arg = (name: string, fallback?: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const HISTORY_URL = arg('history', 'https://raw.githubusercontent.com/hsankc/Cross-line/evidence/market/history.json')!;
const MIN_EDGE = Number(arg('min-edge', '0.1'));
/** Older markets read first (the first version's archive); `--archive none` turns it off. */
const ARCHIVE = arg('archive', 'app/public/data/archive-rounds.json')!;
const ONCE = process.argv.includes('--once');
/** Seconds before betting closes when the agent may bet: late enough that the pool says something, early enough for a slow link. */
const BET_FROM = BigInt(arg('bet-from', '28')!);
const BET_UNTIL = BigInt(arg('bet-until', '8')!);
const TICK_SECS = 3n;

/** The program's error name from a failed send (Anchor logs "Error Code: X"), else the start of the message. */
function reason(error: unknown) {
  const seen = new Set<unknown>();
  for (let e: unknown = error; e && !seen.has(e); e = (e as { cause?: unknown }).cause) {
    seen.add(e);
    // Program errors carry their number in context.code (6000 and up); name them with the generated client.
    const programCode = (e as { context?: { code?: unknown } }).context?.code;
    if (typeof programCode === 'number' && programCode >= 6000) {
      return `${getCrosslineErrorMessage(programCode as CrosslineError) ?? 'program error'} (${programCode})`;
    }
    const text = JSON.stringify((e as { context?: unknown }).context ?? {}) + String((e as Error).message ?? '');
    const code = /Error Code: (\w+)/.exec(text)?.[1] ?? /custom program error: (0x[0-9a-f]+)/i.exec(text)?.[1];
    if (code) return code;
  }
  return (error as Error).message.slice(0, 140);
}
const SIDE: Record<string, Side> = { under: Side.Under, range: Side.Range, over: Side.Over };
const confirmed = { commitment: 'confirmed' } as const;
const sol = (l: bigint) => (Number(l) / 1e9).toFixed(4);
const pct = (x?: number) => (x === undefined ? '—' : `${Math.round(x * 100)}%`);
const log = (line: string) => console.log(`${new Date().toISOString().slice(11, 19)} ${line}`);
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

function rpcUrl() {
  if (process.env.RPC_URL) return process.env.RPC_URL;
  try {
    const env = readFileSync(new URL('../.env', import.meta.url), 'utf8');
    const line = env.split(/\r?\n/).find(l => l.startsWith('RPC_URL='));
    if (line && line.length > 'RPC_URL='.length) return line.slice('RPC_URL='.length).trim();
  } catch { /* no .env */ }
  return 'https://api.devnet.solana.com';
}

const ownerArg = arg('owner');
if (!ownerArg) throw new Error('--owner <address> is required (the wallet that granted the allowance)');
const owner: Address = address(ownerArg);
const agent = await createClient()
  .use(signerFromFile(arg('agent', 'keys/agent.json')!))
  .use(solanaRpc({ rpcUrl: rpcUrl(), transactionConfig: { version: 0 } }));
const [configPda] = await findConfigPda();
const [allowancePda] = await findAllowancePda({ owner, agent: agent.payer.address });
log(`agent ${agent.payer.address} for owner ${owner}`);

let archive: PastRound[] = [];
if (ARCHIVE !== 'none') {
  try {
    archive = (JSON.parse(readFileSync(ARCHIVE, 'utf8')) as { rounds: (PastRound & { closedAt: number })[] }).rounds
      .sort((a, b) => a.closedAt - b.closedAt);
    log(`archive: ${archive.length} older markets from ${ARCHIVE}`);
  } catch { log(`archive ${ARCHIVE} not found; live history only`); }
}
let history: PastRound[] = archive;
let historyAt = 0;
async function loadHistory() {
  if (Date.now() - historyAt < 60_000) return;
  historyAt = Date.now();
  try {
    const res = await fetch(HISTORY_URL, { cache: 'no-store' });
    if (res.ok) history = [...archive, ...((await res.json()) as { rounds: PastRound[] }).rounds];
  } catch { /* keep the last copy */ }
}

const done = new Set<bigint>();

async function tick() {
  const allowance = await fetchMaybeAllowance(agent.rpc, allowancePda, confirmed);
  if (!allowance.exists) { log('no allowance from this owner yet (run agent/allowance.ts grant)'); return; }
  const now = BigInt(Math.floor(Date.now() / 1000));
  if (now >= allowance.data.expiresAt) { log('allowance expired; stopping'); process.exit(0); }
  const rent = await agent.rpc.getMinimumBalanceForRentExemption(BigInt(getAllowanceSize())).send();
  const lamports = (await agent.rpc.getBalance(allowancePda, confirmed).send()).value;
  // Keep room for the rent of a new Bet account (refunded to the agent from the budget).
  const budget = lamports - rent - 2_000_000n;

  const { data: config } = await fetchConfig(agent.rpc, configPda, confirmed);
  if (config.roundCount === 0n) return;
  const roundAddress = await findRoundPda(config.roundCount - 1n);
  const round = await fetchMaybeRound(agent.rpc, roundAddress, confirmed);
  if (!round.exists) return;
  const r: Round = round.data;
  if (done.has(r.id) || r.status !== RoundStatus.Open || now >= r.betsCloseAt - BET_UNTIL) return;
  // Bet late in the window: the pool says more, and fewer bets can move the price after us.
  if (r.betsCloseAt - now > BET_FROM) return;
  // Without an edge, look again on the next tick until the window ends: bets keep moving the price.
  const lastLook = now + TICK_SECS >= r.betsCloseAt - BET_UNTIL;

  const [betPda] = await findBetPda({ round: roundAddress, owner });
  if ((await fetchMaybeBet(agent.rpc, betPda, confirmed)).exists) {
    done.add(r.id);
    log(`round ${r.id}: owner already has a position`);
    return;
  }
  const camera = await fetchMaybeCamera(agent.rpc, r.camera, confirmed);
  const stream = camera.exists ? trafficStreams.find(s => s.name === camera.data.name) : undefined;
  const cam = stream?.id ?? (camera.exists ? camera.data.name : 'unknown');

  await loadHistory();
  const model = modelProbabilities(history, cam, r.rangeLo, r.rangeHi);
  const pools = { under: r.poolUnder, range: r.poolRange, over: r.poolOver };
  const decision = budget > 0n ? decide(pools, model.probs, config.feeBps, {
    cap: allowance.data.perBetCap, budget, minEdge: MIN_EDGE,
  }) : undefined;
  const view = (['under', 'range', 'over'] as const).map(s => `${s} ${pct(model.probs[s])}`).join(' / ');
  if (!decision) {
    if (!lastLook) return;
    done.add(r.id);
    log(`round ${r.id} ${cam} ${r.rangeLo}-${r.rangeHi}: model ${view} (${model.samples} past rounds, ${model.source}); no edge above ${pct(MIN_EDGE)} by the end of the window, skip`);
    return;
  }
  done.add(r.id);
  log(`round ${r.id} ${cam} ${r.rangeLo}-${r.rangeHi}: model ${view}; ${decision.side} model ${pct(decision.p)} vs market ${pct(decision.market)} at ${decision.multiplier.toFixed(2)}x, edge ${pct(decision.edge)} -> bet ${sol(decision.stake)} SOL`);
  try {
    const ix = await getPlaceBetForInstructionAsync({
      agent: agent.payer, owner, round: roundAddress, side: SIDE[decision.side],
      amount: decision.stake, minPayout: decision.minPayout,
    });
    const sent = await agent.sendTransaction([ix]);
    log(`round ${r.id}: placed for ${owner.slice(0, 4)}… tx ${sent.context.signature}`);
  } catch (error) {
    log(`round ${r.id}: bet failed (${reason(error)}), ${Number(r.betsCloseAt) - Math.floor(Date.now() / 1000)} s before close`);
  }
}

for (;;) {
  try { await tick(); } catch (error) { log(`tick failed: ${(error as Error).message.slice(0, 120)}`); }
  if (ONCE && done.size) break;
  await sleep(Number(TICK_SECS) * 1000);
}
