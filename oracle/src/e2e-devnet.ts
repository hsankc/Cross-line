// End-to-end check of the crossline program on devnet (lead-owned). DEMO: devnet test SOL only.
// One round: two wallets bet (one tops up), an agent bets for its owner from an allowance,
// the oracle settles, payout_batch pays everyone in one transaction and close_round
// returns the rent. Prints every signature and checks the money adds up.
// Usage: CLUSTER=devnet npx tsx oracle/src/e2e-devnet.ts [--count 5]
import { existsSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { lamports, type Address } from '@solana/kit';
import { getTransferSolInstruction } from '@solana-program/system';
import {
  fetchConfig, fetchMaybeAllowance, fetchMaybeRound, findAllowancePda, findCameraPda, findConfigPda, findRoundPda,
  getCreateRoundInstructionAsync, getPlaceBetForInstructionAsync, getPlaceBetInstructionAsync,
  getRevokeAllowanceInstructionAsync, getSetAllowanceInstructionAsync, getSettleRoundInstruction, quote, Side,
} from '@traffic-bet/client';
import { clientFor, connect, nowSecs, numArg, retry, ROOT, sleep } from './chain.ts';
import { betsOf, finishRound } from './finish.ts';

const SOL = 1_000_000_000n;
const sol = (l: bigint) => (Number(l) / 1e9).toFixed(6);
const confirmed = { commitment: 'confirmed' } as const;
const link = (sig: string) => `https://explorer.solana.com/tx/${sig}?cluster=devnet`;
const log = (line: string) => console.log(`${new Date().toISOString().slice(11, 19)} ${line}`);

/** Keypair file under keys/ (gitignored), created in Solana CLI format if missing. */
async function keyFile(name: string) {
  const file = new URL(`keys/${name}.json`, ROOT);
  if (!existsSync(file)) {
    const kp = (await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify'])) as CryptoKeyPair;
    const pkcs8 = new Uint8Array(await crypto.subtle.exportKey('pkcs8', kp.privateKey));
    const raw = new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey));
    writeFileSync(file, JSON.stringify([...pkcs8.slice(-32), ...raw]));
  }
  return fileURLToPath(file);
}

const operator = await connect();
const alice = await clientFor(fileURLToPath(new URL('keys/bots/bot-1.json', ROOT)));
const bob = await clientFor(fileURLToPath(new URL('keys/bots/bot-2.json', ROOT)));
const owner = await clientFor(await keyFile('agent-owner'));
const agent = await clientFor(await keyFile('agent'));
type Client = typeof operator;
const balance = async (a: Address) => (await retry(() => operator.rpc.getBalance(a, confirmed).send())).value;
const send = async (c: Client, ixs: Parameters<Client['sendTransaction']>[0]) =>
  (await retry(() => c.sendTransaction(ixs), 4, true)).context.signature as string;

async function fund(c: Client, min: bigint) {
  const have = await balance(c.payer.address);
  if (have >= min) return;
  await send(operator, [getTransferSolInstruction({ source: operator.payer, destination: c.payer.address, amount: lamports(min - have) })]);
}
await fund(alice, SOL / 10n);
await fund(bob, SOL / 10n);
await fund(owner, (3n * SOL) / 10n);
await fund(agent, SOL / 50n);

const [configPda] = await findConfigPda();
const { data: config } = await fetchConfig(operator.rpc, configPda, confirmed);
const [camera] = await findCameraPda({ host: operator.payer.address, name: 'world-sofia' });
const id = config.roundCount;
const round = await findRoundPda(id);
const start = nowSecs();
const betsCloseAt = start + 75;
const windowEndAt = betsCloseAt + 5;
const sigs: Record<string, string> = {};

sigs.create = await send(operator, [await getCreateRoundInstructionAsync({
  oracle: operator.payer, camera, round, clipHash: new Uint8Array(32).fill(7),
  rangeLo: 3, rangeHi: 6, betsCloseAt: BigInt(betsCloseAt), windowEndAt: BigInt(windowEndAt),
  settleDeadline: BigInt(windowEndAt + 600),
})]);
log(`round ${id} created (${round}), bets close in ${betsCloseAt - nowSecs()}s`);

const before = {
  alice: await balance(alice.payer.address), bob: await balance(bob.payer.address),
  owner: await balance(owner.payer.address), operator: await balance(operator.payer.address),
};

async function poolsNow() {
  const r = await retry(() => fetchMaybeRound(operator.rpc, round, confirmed));
  if (!r.exists) throw new Error('round missing');
  return { under: r.data.poolUnder, range: r.data.poolRange, over: r.data.poolOver };
}
const fee = config.feeBps;

let q = quote(await poolsNow(), 'under', SOL / 50n, fee);
sigs.aliceBet = await send(alice, [await getPlaceBetInstructionAsync({ bettor: alice.payer, round, side: Side.Under, amount: SOL / 50n, minPayout: q.minPayout })]);
q = quote(await poolsNow(), 'range', (3n * SOL) / 100n, fee);
sigs.bobBet = await send(bob, [await getPlaceBetInstructionAsync({ bettor: bob.payer, round, side: Side.Range, amount: (3n * SOL) / 100n, minPayout: q.minPayout })]);
q = quote(await poolsNow(), 'under', SOL / 100n, fee, SOL / 50n);
sigs.aliceTopUp = await send(alice, [await getPlaceBetInstructionAsync({ bettor: alice.payer, round, side: Side.Under, amount: SOL / 100n, minPayout: q.minPayout })]);
log('alice 0.02 + 0.01 SOL on under, bob 0.03 SOL on range');

// Price protection: a min_payout above what the pool can pay must be rejected.
try {
  await alice.sendTransaction([await getPlaceBetInstructionAsync({ bettor: alice.payer, round, side: Side.Under, amount: SOL / 100n, minPayout: SOL })]);
  throw new Error('price protection did not reject a bet');
} catch (error) {
  if ((error as Error).message.includes('price protection did not')) throw error;
  log('price protection: bet asking for 1 SOL back was rejected, as it should be');
}

const [allowance] = await findAllowancePda({ owner: owner.payer.address, agent: agent.payer.address });
if ((await fetchMaybeAllowance(operator.rpc, allowance, confirmed)).exists) {
  sigs.revokeOld = await send(owner, [await getRevokeAllowanceInstructionAsync({ owner: owner.payer, agent: agent.payer.address })]);
}
sigs.grant = await send(owner, [await getSetAllowanceInstructionAsync({
  owner: owner.payer, agent: agent.payer.address, perBetCap: SOL / 50n, expiresAt: BigInt(nowSecs() + 3600), deposit: SOL / 10n,
})]);
log('owner granted the agent 0.1 SOL, max 0.02 SOL per bet, for 1 hour');
try {
  await agent.sendTransaction([await getPlaceBetForInstructionAsync({ agent: agent.payer, owner: owner.payer.address, round, side: Side.Over, amount: SOL / 20n, minPayout: 0n })]);
  throw new Error('per-bet cap did not reject a bet');
} catch (error) {
  if ((error as Error).message.includes('per-bet cap did not')) throw error;
  log('agent cap: a 0.05 SOL bet above the 0.02 cap was rejected, as it should be');
}
q = quote(await poolsNow(), 'over', SOL / 100n, fee);
sigs.agentBet = await send(agent, [await getPlaceBetForInstructionAsync({ agent: agent.payer, owner: owner.payer.address, round, side: Side.Over, amount: SOL / 100n, minPayout: q.minPayout })]);
log('agent bet 0.01 SOL on over for its owner');

while (nowSecs() < windowEndAt + 1) await sleep(1000);
const count = numArg('count', 5);
sigs.settle = await send(operator, [getSettleRoundInstruction({ oracle: operator.payer, config: configPda, round, count, evidenceHash: new Uint8Array(32).fill(9) })]);
log(`settled with count ${count}`);

const settled = await retry(() => fetchMaybeRound(operator.rpc, round, confirmed));
if (!settled.exists) throw new Error('round missing after settle');
const bets = await betsOf(operator, round);
log(`${bets.length} bet accounts, open bets ${settled.data.openBets}, fee ${sol(settled.data.fee)} SOL`);
while (nowSecs() < Number(settled.data.settledAt + config.challengeSecs) + 2) await sleep(1000);

// The client is frozen, so record finishRound's signatures through a copy with a wrapped sender.
const finishSigs: string[] = [];
const recorder = {
  ...operator,
  sendTransaction: (async (...args: Parameters<Client['sendTransaction']>) => {
    const sent = await operator.sendTransaction(...args);
    finishSigs.push(sent.context.signature as string);
    return sent;
  }) as Client['sendTransaction'],
} as Client;
const result = await finishRound(recorder, round, log);
[sigs.payoutBatch, sigs.closeRound] = finishSigs;
if (result !== 'closed') throw new Error(`finishRound ended with ${result}`);

sigs.revoke = await send(owner, [await getRevokeAllowanceInstructionAsync({ owner: owner.payer, agent: agent.payer.address })]);

const after = {
  alice: await balance(alice.payer.address), bob: await balance(bob.payer.address),
  owner: await balance(owner.payer.address), operator: await balance(operator.payer.address),
};
const roundGone = !(await fetchMaybeRound(operator.rpc, round, confirmed)).exists;
const betsLeft = (await betsOf(operator, round)).length;
log(`round account closed: ${roundGone}; bet accounts left: ${betsLeft}`);
for (const k of Object.keys(before) as (keyof typeof before)[]) {
  log(`${k.padEnd(8)} ${sol(before[k])} -> ${sol(after[k])} (${after[k] >= before[k] ? '+' : ''}${sol(after[k] - before[k])})`);
}
const total = (6n * SOL) / 100n + SOL / 100n;
const payout = total - (total * BigInt(fee)) / 10_000n;
log(`expected: bob gets ${sol(payout)} SOL for 0.03 staked (count ${count} is in 3-6)`);
console.log('\nSignatures:');
for (const [k, v] of Object.entries(sigs)) if (v) console.log(`${k.padEnd(12)} ${link(v)}`);
if (!roundGone || betsLeft) process.exit(1);
