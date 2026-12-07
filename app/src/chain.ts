import { address, assertAccountExists, fetchEncodedAccount, fetchEncodedAccounts, getBase64Decoder, getBase64Encoder, getI64Decoder, type Address, type Base64EncodedBytes } from '@solana/kit';
import useSWR from 'swr';
import {
  bytesToHex, CROSSLINE_PROGRAM_ADDRESS, decodeRound, fetchAllMaybeRound, fetchMaybeBet, fetchMaybeCamera, fetchMaybeConfig, fetchMaybeRound,
  getAllowanceDecoder, getAllowanceDiscriminatorBytes, getAllowanceSize,
  findBetPda, findConfigPda, findRoundPda, getBetDecoder, getBetDiscriminatorBytes, getBetSize,
  getCameraDecoder, getCameraDiscriminatorBytes,
} from '../../client/src/index';
import { preview, programAddress } from './config';
import { previewAllowances, previewBets, previewCameras, previewConfig, previewHost, previewRounds } from './mock';
import { walletClient } from './wallet-client';

const { rpc } = walletClient;
// The public devnet RPC rate-limits (429); poll gently.
const poll = { refreshInterval: 6000, dedupingInterval: 4000 };
const confirmed = { commitment: 'confirmed' } as const;
const clockSysvar = address('SysvarC1ock11111111111111111111111111111111');

export async function getChainTime() {
  const clock = await fetchEncodedAccount(rpc, clockSysvar, confirmed);
  assertAccountExists(clock);
  // The Clock sysvar stores unix_timestamp after four 8-byte fields.
  return getI64Decoder().decode(clock.data, 32);
}

async function loadCameras(host?: Address) {
  const base64 = getBase64Encoder();
  const discriminator = getBase64Decoder().decode(getCameraDiscriminatorBytes()) as Base64EncodedBytes;
  const accounts = await rpc.getProgramAccounts(programAddress, {
    ...confirmed, encoding: 'base64',
    filters: [
      { memcmp: { offset: 0n, bytes: discriminator, encoding: 'base64' } },
      ...(host ? [{ memcmp: { offset: 8n, bytes: host, encoding: 'base58' as const } }] : []),
    ],
  }).send();
  const decoder = getCameraDecoder();
  return accounts.map(({ pubkey, account }) => ({
    publicKey: pubkey, data: decoder.decode(base64.encode(account.data[0])),
  })).sort((a, b) => a.data.name.localeCompare(b.data.name));
}

export function useCameras() {
  const result = useSWR(preview ? null : 'cameras', () => loadCameras(), poll);
  return preview ? { ...result, data: previewCameras } : result;
}

export function useHostCameras(host: Address | undefined) {
  const result = useSWR(!preview && host ? ['host-cameras', host] as const : null, ([, owner]) => loadCameras(owner), poll);
  return preview ? { ...result, data: previewCameras.filter(camera => camera.data.host === previewHost) } : result;
}

export function useCamera(address: Address) {
  const result = useSWR(preview ? null : ['camera', address] as const, async ([, key]) => {
    const account = await fetchMaybeCamera(rpc, key, confirmed);
    return account.exists && account.programAddress === programAddress ? account.data : null;
  }, poll);
  return preview ? { ...result, data: previewCameras.find(camera => camera.publicKey === address)?.data } : result;
}

async function loadRounds() {
  const [address] = await findConfigPda();
  const config = await fetchMaybeConfig(rpc, address, confirmed);
  if (!config.exists) return { config: null, rounds: [] };
  const count = config.data.roundCount;
  const addresses = await Promise.all(Array.from(
    { length: Number(count > 48n ? 48n : count) }, (_, index) => findRoundPda(count - BigInt(index + 1)),
  ));
  // Decode one by one: accounts created before the v3 upgrade have the old layout and are skipped.
  const encoded = addresses.length ? await fetchEncodedAccounts(rpc, addresses, confirmed) : [];
  const accounts = encoded.flatMap(account => {
    if (!account.exists) return [];
    try { return [decodeRound(account)]; } catch { return []; }
  });
  return { config: config.data, rounds: accounts };
}

export function useRounds() {
  const result = useSWR(preview ? null : 'rounds', loadRounds, poll);
  return preview ? { ...result, data: { config: previewConfig, rounds: previewRounds } } : result;
}

export function useRound(id: bigint | undefined) {
  const result = useSWR(preview || id === undefined ? null : ['round', id.toString()] as const, async ([, value]) => {
    const account = await fetchMaybeRound(rpc, await findRoundPda(BigInt(value)), confirmed);
    return account.exists ? account : null;
  }, poll);
  return preview ? { ...result, data: previewRounds.find(round => round.data.id === id) ?? null } : result;
}

export function useExistingBet(round: Address, owner: Address | undefined) {
  return useSWR(!preview && owner ? ['bet', round, owner] as const : null, async ([, round, owner]) => {
    const [address] = await findBetPda({ round, owner });
    return (await fetchMaybeBet(rpc, address, confirmed)).exists;
  }, poll);
}

/** The wallet's bet in one round (null when it has none or already claimed). */
export function useMyBet(round: Address | undefined, owner: Address | undefined) {
  return useSWR(!preview && round && owner ? ['my-bet', round, owner] as const : null, async ([, round, owner]) => {
    const [address] = await findBetPda({ round, owner });
    const bet = await fetchMaybeBet(rpc, address, confirmed);
    return bet.exists ? bet.data : null;
  }, poll);
}

async function loadBets(owner: Address) {
  const accounts = await rpc.getProgramAccounts(programAddress, {
    ...confirmed, encoding: 'base64',
    filters: [{ dataSize: BigInt(getBetSize()) }, { memcmp: { offset: 40n, bytes: owner, encoding: 'base58' } }],
  }).send();
  const decoder = getBetDecoder();
  const base64 = getBase64Encoder();
  const discriminator = bytesToHex(getBetDiscriminatorBytes());
  const bets = accounts.flatMap(({ account }) => {
    const data = base64.encode(account.data[0]);
    return bytesToHex(data.slice(0, 8)) === discriminator ? [decoder.decode(data)] : [];
  });
  const addresses = [...new Set(bets.map(bet => bet.round))];
  const batches = Array.from({ length: Math.ceil(addresses.length / 100) }, (_, index) =>
    addresses.slice(index * 100, (index + 1) * 100));
  const rounds = (await Promise.all(batches.map(batch => fetchAllMaybeRound(rpc, batch, confirmed)))).flat();
  const byAddress = new Map(rounds.flatMap(account => account.exists ? [[account.address, account.data] as const] : []));
  return bets.sort((a, b) => a.placedAt === b.placedAt ? 0 : a.placedAt > b.placedAt ? -1 : 1)
    .map(bet => ({ bet, round: byAddress.get(bet.round) }));
}

export function useBets(owner: Address | undefined) {
  const result = useSWR(!preview && owner ? ['my-bets', owner] as const : null, ([, owner]) => loadBets(owner), poll);
  return preview ? { ...result, data: previewBets } : result;
}

async function loadAllowances(owner: Address) {
  const size = getAllowanceSize();
  const accounts = await rpc.getProgramAccounts(CROSSLINE_PROGRAM_ADDRESS, {
    ...confirmed, encoding: 'base64',
    filters: [{ dataSize: BigInt(size) }, { memcmp: { offset: 8n, bytes: owner, encoding: 'base58' } }],
  }).send();
  const decoder = getAllowanceDecoder();
  const base64 = getBase64Encoder();
  const discriminator = bytesToHex(getAllowanceDiscriminatorBytes());
  const allowances = accounts.flatMap(({ account }) => {
    if (account.owner !== CROSSLINE_PROGRAM_ADDRESS) return [];
    const data = base64.encode(account.data[0]);
    if (data.length !== size || bytesToHex(data.slice(0, 8)) !== discriminator) return [];
    const allowance = decoder.decode(data);
    return allowance.owner === owner ? [{ allowance, balance: account.lamports }] : [];
  });
  if (!allowances.length) return [];
  const rent = await rpc.getMinimumBalanceForRentExemption(BigInt(size), confirmed).send();
  return allowances.sort((a, b) => a.allowance.agent.localeCompare(b.allowance.agent))
    .map(({ allowance, balance }) => ({ allowance, budgetLeft: balance > rent ? balance - rent : 0n }));
}

export function useAllowances(owner: Address | undefined) {
  const result = useSWR(!preview && owner ? ['allowances', owner] as const : null,
    ([, owner]) => loadAllowances(owner), { refreshInterval: 15_000, dedupingInterval: 6_000 });
  return preview ? { ...result, data: previewAllowances } : result;
}
