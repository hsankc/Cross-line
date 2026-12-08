// Archive of the first version's rounds (lead-owned). DEMO: devnet, test SOL only.
// The previous program (traffic_bet, DMJqUq…) never closed its round accounts, so every round
// played in the first version (27-29 Nov 2026) is still on devnet with its range, count, winner and pools.
// This reads them once and writes them in the open market-history format, so the /stats page and
// the agent backtest have real data. Old and new rounds are kept in separate files because their
// ids overlap.
// Usage: npx tsx oracle/src/import-archive.ts   (reads RPC_URL from the environment)
import { writeFileSync, mkdirSync } from 'node:fs';
import { address, getAddressDecoder, getBase58Decoder, type Address } from '@solana/kit';
import { connect, retry, ROOT } from './chain.ts';
import type { MarketHistory, MarketRecord } from './market-history.ts';

const OLD_PROGRAM = address('DMJqUqf5cNcBFrUyzACK32mkox8pwVFesrxSZk9MtC3D');
const ROUND_DISC = [87, 127, 165, 51, 73, 78, 116, 174];
const CAMERA_DISC = [30, 181, 151, 13, 130, 49, 202, 127];
const SIDES = ['under', 'range', 'over'] as const;

const client = await connect();
const addr = getAddressDecoder();
const b58 = getBase58Decoder();

async function accountsWith(disc: number[]) {
  const list = await retry(() => client.rpc.getProgramAccounts(OLD_PROGRAM, {
    encoding: 'base64',
    filters: [{ memcmp: { offset: 0n, bytes: b58.decode(new Uint8Array(disc)) as never, encoding: 'base58' } }],
  }).send(), 6, true);
  return list.map(({ pubkey, account }) => ({ pubkey, data: Buffer.from(account.data[0] as string, 'base64') }));
}

// Camera: disc(8) host(32) name(string: u32 len + bytes) ...
const cameras = new Map<Address, string>();
for (const { pubkey, data } of await accountsWith(CAMERA_DISC)) {
  const len = data.readUInt32LE(40);
  cameras.set(pubkey, data.subarray(44, 44 + len).toString('utf8'));
}

// Round layout of traffic_bet (see the import commit's idl/traffic_bet.json).
interface OldRound extends MarketRecord { status: number; createdAt: number; settledAt: number; fee: number }
function decodeRound(d: Buffer): OldRound {
  const camera = addr.decode(d.subarray(16, 48));
  let o = 112;
  const lo = d.readUInt32LE(o); const hi = d.readUInt32LE(o + 4); o += 8;
  const createdAt = Number(d.readBigInt64LE(o)); const betsCloseAt = Number(d.readBigInt64LE(o + 8)); o += 32;
  const status = d[o]; o += 1;
  const count = d.readUInt32LE(o); o += 4 + 32;
  const hasWinner = d[o] === 1; const side = hasWinner ? d[o + 1] : -1; o += hasWinner ? 2 : 1;
  const pools: [number, number, number] = [Number(d.readBigUInt64LE(o)), Number(d.readBigUInt64LE(o + 8)), Number(d.readBigUInt64LE(o + 16))];
  o += 24;
  const fee = Number(d.readBigUInt64LE(o)); o += 8 + 1;
  const settledAt = Number(d.readBigInt64LE(o)); o += 8;
  const bettors = d.readUInt32LE(o);
  const settled = status === 1 && hasWinner;
  return {
    id: Number(d.readBigUInt64LE(8)), cam: cameras.get(camera) ?? camera, lo, hi,
    count: settled ? count : null, win: settled ? SIDES[side] : null,
    pools, bettors, closedAt: betsCloseAt, status, createdAt, settledAt, fee,
  };
}

const raw = await accountsWith(ROUND_DISC);
const sizes = new Map<number, number>();
for (const { data } of raw) sizes.set(data.length, (sizes.get(data.length) ?? 0) + 1);
console.log('round account sizes', [...sizes].map(([k, v]) => `${k}B x${v}`).join(', '));
const skipped: number[] = [];
const all = raw.flatMap(({ data }) => {
  try { return [decodeRound(data)]; } catch { skipped.push(data.length); return []; }
});
if (skipped.length) console.log(`skipped ${skipped.length} accounts with an older layout`);
const finished = all.filter(r => r.status !== 0).sort((a, b) => a.id - b.id);
const rounds: MarketRecord[] = finished.map(({ id, cam, lo, hi, count, win, pools, bettors, closedAt }) =>
  ({ id, cam, lo, hi, count, win, pools, bettors, closedAt }));
const history: MarketHistory & { source: string } = {
  version: 1,
  updatedAt: Math.floor(Date.now() / 1000),
  source: `Rounds of the first version of Crossline (27-29 Nov 2026), played on the previous program traffic_bet ${OLD_PROGRAM} on devnet. Most stakes were placed by labelled demo bots.`,
  rounds,
};
const dir = new URL('app/public/data/', ROOT);
mkdirSync(dir, { recursive: true });
writeFileSync(new URL('archive-rounds.json', dir), `${JSON.stringify(history)}\n`);

const settled = rounds.filter(r => r.win);
const volume = rounds.reduce((s, r) => s + r.pools[0] + r.pools[1] + r.pools[2], 0);
console.log(`${all.length} round accounts, ${finished.length} finished (${settled.length} settled, ${finished.length - settled.length} void), ${all.length - finished.length} still open`);
console.log(`${cameras.size} cameras, ${new Set(rounds.map(r => r.cam)).size} used; volume ${(volume / 1e9).toFixed(2)} SOL; bets ${rounds.reduce((s, r) => s + r.bettors, 0)}`);
console.log(`first ${new Date(finished[0].closedAt * 1000).toISOString()}, last ${new Date(finished.at(-1)!.closedAt * 1000).toISOString()}`);
console.log('wrote app/public/data/archive-rounds.json');
