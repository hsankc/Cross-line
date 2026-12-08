// DEMO on Solana devnet. Pre-recorded footage and vehicle counts prepared offline.
import { randomInt } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Address } from '@solana/kit';
import {
  bytesToHex, CameraStatus, fetchAllMaybeCamera, fetchConfig, fetchMaybeRound, findCameraPda,
  findConfigPda, findRoundPda, getCreateRoundInstructionAsync,
  getSettleRoundInstruction, getVoidRoundInstructionAsync, hexToBytes, recount, RoundStatus, sha256Hex, type Evidence,
} from '@traffic-bet/client';
import { connect, nowSecs, numArg, PUBLIC_DIR, retry, ROOT, signerAt, sleep } from './chain.ts';
import { betsOf, finishAgain, finishRound } from './finish.ts';
import { loadLeaderboard, recordRound } from './leaderboard.ts';
import { addRecord, HISTORY_PATH, parseHistory, recordOf } from './market-history.ts';
import { publishFiles, readEvidenceFile, syncEvidence } from './publish.ts';
import { loadLegacyClips, loadWorldClips, type ReplayClip } from './replay-catalog.ts';
import { createShowFeed } from './show-feed.ts';
import { suggestRange } from './stats.ts';

const BET_SECS = numArg('bet-secs', 45);
const RANGE_WIDTH = numArg('range-width', 1);
const LINE_SHIFT = numArg('line-shift', 3);
const MAX_ROUNDS = numArg('rounds', 0); // 0 = run until stopped
const PORT = numArg('port', 8787);
const SETTLE_GRACE = 600;
const HISTORY_SIZE = 20;
const MAX_COUNT = 0xffff_ffff;
const confirmed = { commitment: 'confirmed' } as const;

type Candidate = { clip: ReplayClip; legacy: boolean };
type VerifiedClip = Awaited<ReturnType<typeof verifyClip>>;

for (const [flag, value, min, max] of [
  ['bet-secs', BET_SECS, 1, Number.MAX_SAFE_INTEGER],
  ['range-width', RANGE_WIDTH, 0, MAX_COUNT],
  ['line-shift', LINE_SHIFT, 0, 1000],
  ['rounds', MAX_ROUNDS, 0, Number.MAX_SAFE_INTEGER],
  ['port', PORT, 1, 65535],
] as const) {
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new Error(`--${flag} must be a whole number between ${min} and ${max}`);
  }
}

async function verifyClip(clip: ReplayClip) {
  const clipSha = await sha256Hex(readFileSync(new URL(`clips/${clip.file}`, PUBLIC_DIR)));
  if (clipSha !== clip.sha256) throw new Error('clip SHA-256 mismatch');
  const bytes = readFileSync(new URL(`evidence/${clip.id}.json`, PUBLIC_DIR));
  const evidenceSha = await sha256Hex(bytes);
  if (evidenceSha !== clip.evidenceSha256) throw new Error('evidence SHA-256 mismatch');
  const evidence = JSON.parse(bytes.toString('utf8')) as Evidence;
  if (evidence.clipId !== clip.id || evidence.clipSha256 !== clipSha) {
    throw new Error('evidence belongs to a different clip');
  }
  if (recount(evidence).count !== clip.expected || evidence.count !== clip.expected) {
    throw new Error('evidence count mismatch');
  }
  // Chain timestamps use whole seconds. Round up for the fractional legacy durations.
  const duration = Math.ceil(clip.duration);
  const crossings = evidence.crossings.map(({ t }) => t).sort((a, b) => a - b);
  if (!Number.isSafeInteger(duration) || duration < 1 || crossings.length !== clip.expected ||
      crossings.some(t => !Number.isFinite(t) || t < 0 || t > duration)) {
    throw new Error('invalid replay timing or crossings');
  }
  return { clipSha, evidenceSha, duration, crossings };
}

async function pickClip<T extends Candidate>(pool: T[], lastClip?: string) {
  for (;;) {
    const choices = pool.filter(({ clip }) => clip.id !== lastClip);
    if (!choices.length) throw new Error('No usable clip remains that differs from the previous round');
    const candidate = choices[randomInt(choices.length)];
    try {
      return { candidate, material: await verifyClip(candidate.clip) };
    } catch (error) {
      console.error(`Skipping ${candidate.clip.id}: ${(error as Error).message}`);
      pool.splice(pool.indexOf(candidate), 1);
    }
  }
}

async function dryRun(candidates: Candidate[]) {
  const counts: number[] = [];
  for (let i = 0; i < 3; i++) {
    const { candidate, material } = await pickClip(candidates);
    const { clip } = candidate;
    const [lo, hi] = replayRange(counts);
    console.log(`${clip.id} duration=${clip.duration}s window=${material.duration}s expected=${clip.expected} clip SHA-256=OK evidence SHA-256=OK recount=OK range=${lo}-${hi}`);
    counts.push(clip.expected); // Simulate a settlement for the next dry-run round.
    candidates.splice(candidates.indexOf(candidate), 1);
  }
}

/**
 * The line is the median of recent counts, moved by a random step of up to LINE_SHIFT. The replay show reuses a
 * few recorded clips with fixed counts, so a fixed line would let the clip decide the side (Under never won).
 * The step does not depend on the clip, so the oracle never sets the line from the answer.
 */
function replayRange(counts: number[]): [number, number] {
  const [lo, hi] = suggestRange(counts, RANGE_WIDTH, 5);
  const shift = randomInt(2 * LINE_SHIFT + 1) - LINE_SHIFT;
  const shiftedLo = Math.max(1, lo + shift);
  return [shiftedLo, Math.min(Math.max(shiftedLo, hi + shift), MAX_COUNT)];
}

async function waitUntil(seconds: number) {
  let remaining = seconds * 1000 - Date.now();
  while (remaining > 0) {
    await sleep(Math.min(remaining, 2_147_483_647));
    remaining = seconds * 1000 - Date.now();
  }
}

async function runShow(candidates: Candidate[]) {
  if ((process.env.CLUSTER ?? 'devnet') !== 'devnet') throw new Error('Replay uses devnet test SOL only');
  const client = await connect();
  const genesis = await retry(() => client.rpc.getGenesisHash().send());
  if (!genesis.startsWith('EtWTRABZaYq6iMfeYKouRu166VU2xqa1')) throw new Error('RPC is not Solana devnet');
  const [configPda] = await findConfigPda();
  const { data: config } = await retry(() => fetchConfig(client.rpc, configPda, confirmed));
  if (config.oracle !== client.payer.address) throw new Error('The configured wallet is not the devnet oracle');

  const cameras: (Candidate & { camera: Address })[] = [];
  for (const candidate of candidates) {
    const { clip, legacy } = candidate;
    const keypair = new URL(`keys/hosts/${clip.name}.json`, ROOT);
    if (legacy && !existsSync(keypair)) {
      console.error(`Skipping ${clip.id}: legacy host wallet missing. Run full devnet setup to include it.`);
      continue;
    }
    const host = legacy ? (await signerAt(fileURLToPath(keypair))).address : client.payer.address;
    const [camera] = await findCameraPda({ host, name: clip.name });
    cameras.push({ ...candidate, camera });
  }
  const registered = cameras.length
    ? await retry(() => fetchAllMaybeCamera(client.rpc, cameras.map(({ camera }) => camera), confirmed))
    : [];
  const pool = cameras.filter(({ clip }, i) => {
    const account = registered[i];
    if (account.exists && account.data.status === CameraStatus.Approved) return true;
    console.error(`Skipping ${clip.id}: run devnet setup to register and approve this camera.`);
    return false;
  });
  if (pool.length < 2) throw new Error('Replay needs at least two approved cameras');

  const feed = createShowFeed(PORT);
  const counts: number[] = [];
  const feeQueue = new Set<Address>();

  async function collectDue() {
    for (const round of feeQueue) {
      const result = await finishRound(client, round, console.log);
      if (!finishAgain(result)) feeQueue.delete(round);
    }
  }

  async function openRound(id: bigint, camera: Address, material: VerifiedClip, lo: number, hi: number) {
    const round = await findRoundPda(id);
    for (let attempt = 0; attempt < 4; attempt++) {
      const betsCloseAt = nowSecs() + BET_SECS;
      const windowEndAt = betsCloseAt + material.duration;
      const instruction = await getCreateRoundInstructionAsync({
        oracle: client.payer, camera, round, clipHash: hexToBytes(material.clipSha), rangeLo: lo, rangeHi: hi,
        betsCloseAt: BigInt(betsCloseAt), windowEndAt: BigInt(windowEndAt),
        settleDeadline: BigInt(windowEndAt + SETTLE_GRACE),
      });
      try {
        await client.sendTransaction([instruction]);
      } catch (error) {
        console.error(`round ${id}: create confirmation failed (${(error as Error).message})`);
      }
      const landed = await retry(() => fetchMaybeRound(client.rpc, round, confirmed));
      if (landed.exists) {
        const data = landed.data;
        if (data.camera !== camera || bytesToHex(data.clipHash) !== material.clipSha ||
            data.rangeLo !== lo || data.rangeHi !== hi || data.status !== RoundStatus.Open ||
            data.windowEndAt - data.betsCloseAt !== BigInt(material.duration) ||
            data.settleDeadline - data.windowEndAt !== BigInt(SETTLE_GRACE)) {
          throw new Error(`On-chain round ${id} differs from the replay round`);
        }
        return { round, data };
      }
      await sleep(1500 * (attempt + 1));
    }
    throw new Error(`Could not confirm opening round ${id}`);
  }

  // Open data: each finished round goes to market/history.json on the evidence branch, marked as a
  // replay. One update at a time, so two rounds never overwrite each other's record.
  let synced: Promise<void> | undefined;
  let historyChain: Promise<void> = Promise.resolve();
  function publishHistory(round: Address, cam: string, owners?: string[]) {
    historyChain = historyChain.then(async () => {
      await (synced ??= syncEvidence());
      const state = await retry(() => fetchMaybeRound(client.rpc, round, confirmed));
      if (!state.exists) return;
      const record = { ...recordOf(state.data, cam, owners), replay: true as const };
      const history = addRecord(parseHistory(await readEvidenceFile(HISTORY_PATH).catch(() => undefined)), record, nowSecs());
      await publishFiles([{ path: HISTORY_PATH, data: JSON.stringify(history) }], { message: `replay round ${state.data.id} (DEMO)` });
    }).catch(error => console.error(`history: ${(error as Error).message.slice(0, 120)}`));
  }

  let board: Promise<void> | undefined;
  /** Adds a settled round's bets to the public leaderboard (before payout closes the bet accounts). */
  function publishBoard(round: Address) {
    historyChain = historyChain.then(async () => {
      await (synced ??= syncEvidence());
      await (board ??= loadLeaderboard());
      const state = await retry(() => fetchMaybeRound(client.rpc, round, confirmed));
      if (state.exists) await recordRound(client, round, state.data);
    }).catch(error => console.error(`leaderboard: ${(error as Error).message.slice(0, 120)}`));
  }

  async function settle(round: Address, clip: ReplayClip, hash: string, deadline: number) {
    const instruction = getSettleRoundInstruction({
      oracle: client.payer, config: configPda, round, count: clip.expected, evidenceHash: hexToBytes(hash),
    });
    for (;;) {
      try {
        await client.sendTransaction([instruction]);
      } catch (error) {
        console.error(`round settlement awaiting confirmation: ${(error as Error).message}`);
      }
      const state = await fetchMaybeRound(client.rpc, round, confirmed).catch(() => undefined);
      if (state?.exists && state.data.status === RoundStatus.Void) return false;
      if (state?.exists && state.data.status === RoundStatus.Settled) {
        if (state.data.count !== clip.expected || bytesToHex(state.data.evidenceHash) !== hash) {
          throw new Error(`Round ${state.data.id} settled with a different count or evidence hash`);
        }
        return true;
      }
      if (nowSecs() > deadline) throw new Error(`Settlement unconfirmed at the deadline for ${clip.id}`);
      await sleep(2500);
    }
  }

  const server = feed.startFeed();
  try {
    await new Promise<void>((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });
    console.log(`DEMO replay show: pre-recorded footage counted offline. Feed at http://127.0.0.1:${PORT}/events`);
    for (let played = 0; MAX_ROUNDS === 0 || played < MAX_ROUNDS; played++) {
      const { data: { roundCount } } = await retry(() => fetchConfig(client.rpc, configPda, confirmed));
      let lastClip: string | undefined;
      if (roundCount > 0n) {
        const previous = await findRoundPda(roundCount - 1n);
        const state = await retry(() => fetchMaybeRound(client.rpc, previous, confirmed));
        if (state.exists && state.data.status === RoundStatus.Open) {
          // A round left open by another oracle (or a crash): void it as admin so everyone is refunded.
          console.log(`round ${roundCount - 1n} is still open from an earlier run: voiding it (refunds)`);
          const voidIx = await getVoidRoundInstructionAsync({ admin: client.payer, round: previous });
          await retry(() => client.sendTransaction([voidIx]));
          feeQueue.add(previous);
        }
        // A missing previous round was paid out and closed (close_round returns its rent).
        if (state.exists) {
          const lastHash = bytesToHex(state.data.clipHash);
          lastClip = pool.find(({ clip }) => clip.sha256 === lastHash)?.clip.id;
        }
        // After a restart, pay out and close the rounds an earlier run left behind (missing ones are skipped).
        if (played === 0) {
          for (let id = roundCount - 1n; id >= 0n && id >= roundCount - 12n; id--) feeQueue.add(await findRoundPda(id));
        }
      }
      const { candidate: { clip, camera }, material } = await pickClip(pool, lastClip);
      const [lo, hi] = replayRange(counts);
      const { round, data } = await openRound(roundCount, camera, material, lo, hi);
      const id = data.id.toString();
      const betsCloseAt = Number(data.betsCloseAt);
      const windowEndAt = Number(data.windowEndAt);
      feed.emit({ type: 'round', id, camera: clip.id, lo, hi, createdAt: Number(data.createdAt), betsCloseAt, windowEndAt });
      console.log(`round ${id} open on ${clip.id} (range ${lo}-${hi})`);

      await waitUntil(betsCloseAt);
      let count = 0;
      for (;;) {
        const t = Date.now() / 1000;
        while (count < material.crossings.length && t >= betsCloseAt + material.crossings[count]) count++;
        feed.emit({ type: 'count', id, camera: clip.id, count, t });
        if (count === material.crossings.length) break;
        await waitUntil(betsCloseAt + material.crossings[count]);
      }
      await waitUntil(windowEndAt);

      const settled = await settle(round, clip, material.evidenceSha, Number(data.settleDeadline));
      const outcome = !settled ? 'Void' : clip.expected < lo ? 'Under' : clip.expected <= hi ? 'Range' : 'Over';
      feed.emit({ type: 'result', id, camera: clip.id, count: settled ? clip.expected : -1, outcome, t: nowSecs() });
      if (settled) {
        counts.push(clip.expected);
        if (counts.length > HISTORY_SIZE) counts.shift();
        feeQueue.add(round);
      }
      console.log(`round ${id}: ${outcome}${settled ? ` (${clip.expected} vehicles, evidence ${material.evidenceSha.slice(0, 12)})` : ''}`);
      // Read the bettors now: payout closes the bet accounts after the challenge window.
      if (settled) publishBoard(round);
      publishHistory(round, clip.name, (await betsOf(client, round).catch(() => [])).map(b => b.owner));
      await collectDue().catch(error => console.error(`fees: ${(error as Error).message}`));
    }
    for (let attempt = 0; attempt < 12 && feeQueue.size; attempt++) {
      await sleep(5000);
      await collectDue().catch(error => console.error(`fees: ${(error as Error).message}`));
    }
    if (feeQueue.size) console.error(`${feeQueue.size} rounds still awaiting fee collection`);
  } finally {
    server.close();
    server.closeAllConnections();
  }
}

const candidates = [
  ...loadWorldClips().map(clip => ({ clip, legacy: false })),
  ...(process.argv.includes("--legacy") ? loadLegacyClips().map(clip => ({ clip, legacy: true })) : []),
];
if (process.argv.includes('--dry')) await dryRun(candidates);
else await runShow(candidates);
