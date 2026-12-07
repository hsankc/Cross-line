import { address, none, some } from '@solana/kit';
import { CameraStatus, RoundStatus, Side, getAllowanceDiscriminatorBytes, type Allowance, type Bet, type Camera, type Round } from '../../client/src/index';
import { nowSeconds } from './round';
import { MARKET_SIDES, type MarketHistory, type MarketRound } from './statsData';

// DEMO preview fixtures. They describe a sample scoreboard, independent of the clip and RPC.
const start = BigInt(Math.floor(nowSeconds()));
const empty = new Uint8Array(32);
// Public identifiers used only as keys for DEMO preview rows.
const keys = [
  '11111111111111111111111111111111',
  'SysvarC1ock11111111111111111111111111111111',
  'SysvarRent111111111111111111111111111111111',
  'SysvarStakeHistory1111111111111111111111111',
].map(address);

const cameraExamples = [
  { name: 'nyc-avenue-01', country: 'US', status: CameraStatus.Approved, rounds: 8n, earned: 125_000_000n, host: keys[0] },
  { name: 'motorway-aerial-01', country: 'XX', status: CameraStatus.Approved, rounds: 12n, earned: 180_000_000n, host: keys[0] },
  { name: 'tokyo-crossing-01', country: 'JP', status: CameraStatus.Pending, rounds: 0n, earned: 0n, host: keys[1] },
  { name: 'istanbul-highway-01', country: 'TR', status: CameraStatus.Approved, rounds: 6n, earned: 90_000_000n, host: keys[0] },
];
export const previewHost = keys[0];
export const previewAllowances: { allowance: Allowance; budgetLeft: bigint }[] = [
  {
    allowance: {
      discriminator: getAllowanceDiscriminatorBytes(), owner: previewHost, agent: keys[1], bump: 0,
      perBetCap: 20_000_000n, expiresAt: start + 7n * 86_400n, spent: 60_000_000n, bets: 3,
    },
    budgetLeft: 140_000_000n,
  },
  {
    allowance: {
      discriminator: getAllowanceDiscriminatorBytes(), owner: previewHost, agent: keys[2], bump: 0,
      perBetCap: 10_000_000n, expiresAt: start - 86_400n, spent: 20_000_000n, bets: 2,
    },
    budgetLeft: 80_000_000n,
  },
];
export const previewCameras = cameraExamples.map(({ country, ...camera }, index): { publicKey: typeof keys[number]; data: Camera } => ({
  publicKey: keys[index],
  data: { ...camera, country: new TextEncoder().encode(country), discriminator: empty, registeredAt: start, bump: 0 },
}));

const fixture: Round = {
  discriminator: empty, bump: 0, id: 24n, camera: keys[0], host: keys[0], rangeLo: 10, rangeHi: 12,
  clipHash: empty, evidenceHash: empty, createdAt: start, betsCloseAt: start + 45n,
  windowEndAt: start + 66n, settleDeadline: start + 126n, settledAt: 0n,
  count: 0, status: RoundStatus.Open, winningSide: none(), bettors: 19,
  poolUnder: 720_000_000n, poolRange: 1_050_000_000n, poolOver: 1_280_000_000n, fee: 0n, payer: keys[0], openBets: 19, paidOut: 0n,
};
const finished: Round = {
  ...fixture, id: 23n, camera: keys[1], rangeLo: 5, rangeHi: 7, createdAt: start - 240n, betsCloseAt: start - 210n,
  windowEndAt: start - 203n, settledAt: start - 200n, settleDeadline: start - 143n,
  status: RoundStatus.Settled, count: 6, winningSide: some(Side.Range), fee: 50_000_000n,
};

const fixtures: Round[] = [fixture, finished, {
  ...finished, id: 22n, camera: keys[2], host: keys[1], rangeLo: 2, rangeHi: 4, count: 0,
  status: RoundStatus.Void, winningSide: none(), settledAt: 0n, fee: 0n,
}];

export const previewRounds = fixtures.map((data, index) => ({ data, address: keys[index] }));
export const previewConfig = { feeBps: 250, hostShareBps: 5000, challengeSecs: 120n };
export const previewBets = previewRounds.slice(1).map(({ data, address }): { round: Round; bet: Bet } => ({
  round: data,
  bet: { discriminator: empty, round: address, owner: keys[0], side: Side.Over, amount: 50_000_000n, placedAt: data.createdAt, placedBy: keys[0], bump: 0 },
}));

/** Seeded DEMO market data for the stats preview. */
export function mockMarketHistory(): MarketHistory {
  const cameras = [
    ['nyc-avenue-01', 10], ['istanbul-highway-01', 21], ['tokyo-crossing-01', 7],
    ['london-ring-road-01', 15], ['la-i10-01', 24], ['lisbon-waterfront-01', 5],
  ] as const;
  let seed = 42;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
  const updatedAt = Number(start);
  const rounds = Array.from({ length: 120 }, (_, i): MarketRound => {
    const [cam, typical] = cameras[Math.floor(random() * cameras.length)];
    const lo = typical - 2 + Math.floor(random() * 3) - 1;
    const hi = lo + 4;
    const weights = MARKET_SIDES.map(() => random() ** 2);
    const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
    const bettorCount = 4 + Math.floor(random() * 44);
    const pools: MarketRound['pools'] = [0, 0, 0];
    for (let j = 0; j < bettorCount; j++) {
      const pick = random() * totalWeight;
      const side = pick < weights[0] ? 0 : pick < weights[0] + weights[1] ? 1 : 2;
      pools[side] += (1 + Math.floor(random() * 16)) * 5_000_000;
    }
    const result = random() * totalWeight;
    const voided = random() < 0.06;
    const win = voided ? null : MARKET_SIDES[result < weights[0] ? 0 : result < weights[0] + weights[1] ? 1 : 2];
    const count = win === null ? null
      : win === 'under' ? Math.max(0, lo - 1 - Math.floor(random() * 5))
      : win === 'over' ? hi + 1 + Math.floor(random() * 5) : lo + Math.floor(random() * (hi - lo + 1));
    return { id: 101 + i, cam, lo, hi, count, win, pools, bettors: bettorCount, closedAt: updatedAt - (120 - i) * 180 };
  });
  return { version: 1, updatedAt, rounds };
}
