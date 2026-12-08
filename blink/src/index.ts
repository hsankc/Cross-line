// Crossline API on Cloudflare Workers. DEMO: devnet, test SOL only.
//
//   GET  /actions.json            Solana Actions discovery (maps /bet to the action)
//   GET  /api/actions/bet         Blink card for the round that is open now, with live odds
//   POST /api/actions/bet?side=&amount=   unsigned place_bet transaction for the wallet in the body
//   GET  /api/markets             the current round and its odds as JSON (for agents and bots)
//   POST /api/faucet              sends 0.2 test SOL to the wallet in the body, once a day per wallet
//   GET  /api/faucet?account=     when that wallet can take test SOL again
//
// The transaction is built with the same generated client and the same odds math as the web
// app. It carries `min_payout`, so the program rejects the bet (nothing is charged) if other bets
// cut the payout by more than 10% before it lands.
import {
  address, appendTransactionMessageInstructions, compileTransaction, createKeyPairSignerFromBytes, createNoopSigner,
  createSolanaRpc, createTransactionMessage, getBase64EncodedWireTransaction, isAddress, lamports, pipe,
  setTransactionMessageFeePayerSigner, setTransactionMessageLifetimeUsingBlockhash, signTransactionMessageWithSigners,
  type Address,
} from '@solana/kit';
import { getTransferSolInstruction } from '@solana-program/system';
import {
  fetchConfig, fetchMaybeBet, fetchMaybeCamera, fetchMaybeRound, findBetPda, findConfigPda, findRoundPda,
  getPlaceBetInstructionAsync, impliedProbabilities, quote, RoundStatus, Side, currentMultipliers,
  type OddsSide, type Pools, type Round,
} from '../../client/src/index.ts';
import { trafficStreams } from '../../client/src/live-video.ts';

export interface Env {
  /** Devnet RPC (secret; a private endpoint such as Helius). Falls back to the public devnet RPC. */
  RPC_URL?: string;
  /** Public web app, e.g. https://hsankc.github.io/Cross-line/ */
  SITE_URL?: string;
  /** Secret key (JSON byte array) of a separate devnet faucet wallet; see oracle/src/faucet-setup.ts. */
  FAUCET_KEY?: string;
}

const DEVNET = 'solana:EtWTRABZaYq6iMfeYKouRu166VRtvqhC1';
const ACTION_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,POST,PUT,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, Content-Encoding, Accept-Encoding, X-Action-Version, X-Blockchain-Ids',
  'Access-Control-Expose-Headers': 'X-Action-Version, X-Blockchain-Ids',
  'X-Action-Version': '2.4',
  'X-Blockchain-Ids': DEVNET,
  'Content-Type': 'application/json',
};
const STAKES = ['0.01'];
const SIDES: OddsSide[] = ['under', 'range', 'over'];
const SIDE_ENUM: Record<OddsSide, Side> = { under: Side.Under, range: Side.Range, over: Side.Over };
/** Seconds before bets close when the Blink stops offering the round (signing takes a moment). */
const MARGIN = 4;
const MIN_LAMPORTS = 1_000_000n;
const MAX_LAMPORTS = 1_000_000_000n; // 1 test SOL per bet from a Blink
const confirmed = { commitment: 'confirmed' } as const;

const json = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { ...ACTION_HEADERS, ...extra } });
const nowSecs = () => Math.floor(Date.now() / 1000);
const sol = (lamports: bigint) => (Number(lamports) / 1e9).toFixed(lamports % 1_000_000n === 0n ? 3 : 4).replace(/\.?0+$/, '');
const pct = (x: number) => `${Math.round(x * 100)}%`;

function parseSol(input: string | null): bigint | undefined {
  if (!input || !/^\d*\.?\d+$/.test(input)) return;
  const [whole, fraction = ''] = input.split('.');
  if (fraction.length > 9) return;
  const lamports = BigInt(whole || '0') * 1_000_000_000n + BigInt(fraction.padEnd(9, '0'));
  return lamports >= MIN_LAMPORTS && lamports <= MAX_LAMPORTS ? lamports : undefined;
}

interface Market {
  address: Address;
  round: Round;
  feeBps: number;
  camera?: { title: string; city: string; country: string };
  /** True while the Blink may still offer the round. */
  open: boolean;
}

/** The newest round and whether it is still taking bets. */
async function currentMarket(env: Env): Promise<Market | undefined> {
  const rpc = createSolanaRpc(env.RPC_URL || 'https://api.devnet.solana.com');
  const [configPda] = await findConfigPda();
  const { data: config } = await fetchConfig(rpc, configPda, confirmed);
  if (config.roundCount === 0n) return;
  const roundAddress = await findRoundPda(config.roundCount - 1n);
  const round = await fetchMaybeRound(rpc, roundAddress, confirmed);
  if (!round.exists) return;
  const cameraAccount = await fetchMaybeCamera(rpc, round.data.camera, confirmed);
  const name = cameraAccount.exists ? cameraAccount.data.name : undefined;
  const place: Place | undefined = trafficStreams.find(s => s.name === name)
    ?? (name?.startsWith('world-') ? (await worldClips(env)).find(c => c.name === name) : undefined);
  return {
    address: roundAddress,
    round: round.data,
    feeBps: config.feeBps,
    camera: place ? { title: place.title, city: place.city, country: place.country } : undefined,
    open: round.data.status === RoundStatus.Open && nowSecs() < Number(round.data.betsCloseAt) - MARGIN,
  };
}

type Place = { title: string; city: string; country: string };
let worldCache: { at: number; clips: (Place & { name: string })[] } | undefined;

/** Recorded world clips of the replay show (the web app's clips/world.json), cached for an hour. */
async function worldClips(env: Env) {
  if (worldCache && Date.now() - worldCache.at < 3_600_000) return worldCache.clips;
  try {
    const response = await fetch(`${env.SITE_URL || 'https://hsankc.github.io/Cross-line/'}clips/world.json`);
    if (response.ok) worldCache = { at: Date.now(), clips: await response.json() };
  } catch { /* keep the old list, or none */ }
  return worldCache?.clips ?? [];
}

const poolsOf = (round: Round): Pools => ({ under: round.poolUnder, range: round.poolRange, over: round.poolOver });

function sideLabel(side: OddsSide, round: Round) {
  if (side === 'under') return `Under ${round.rangeLo}`;
  if (side === 'over') return `Over ${round.rangeHi}`;
  return round.rangeLo === round.rangeHi ? `Exactly ${round.rangeLo}` : `${round.rangeLo}–${round.rangeHi}`;
}

function oddsLine(market: Market) {
  const pools = poolsOf(market.round);
  const probs = impliedProbabilities(pools);
  const mult = currentMultipliers(pools, market.feeBps);
  if (!probs) return 'No bets yet: the first bet sets the odds.';
  return SIDES.map(s => `${sideLabel(s, market.round)}: ${pct(probs[s])}${mult[s] ? ` · ${mult[s]!.toFixed(2)}×` : ''}`).join('   ');
}

function card(env: Env, market: Market | undefined, origin: string) {
  const site = env.SITE_URL || 'https://hsankc.github.io/Cross-line/';
  const icon = `${site}blink-card.png`;
  if (!market || !market.open) {
    const next = market && market.round.status === RoundStatus.Open
      ? 'Betting just closed; the cars are being counted now.'
      : 'The round is being settled.';
    return {
      type: 'action', icon, title: 'Crossline: bet on live traffic',
      description: `${next} A new round opens about every 80 seconds. Refresh to bet on the next one, or watch live at ${site}`,
      label: 'Next round soon', disabled: true,
    };
  }
  const { round } = market;
  const where = market.camera ? `${market.camera.title}, ${market.camera.city}` : 'a live traffic camera';
  const left = Math.max(0, Number(round.betsCloseAt) - nowSecs());
  // Relative hrefs resolve against the URL the client fetched, so they stay https behind a tunnel or proxy.
  void origin;
  const base = '/api/actions/bet';
  return {
    type: 'action',
    icon,
    title: `How many vehicles will cross the line? Round #${round.id}`,
    description: `${where}. 30 seconds of live video, counted by a vision oracle; the count and its evidence hash go on-chain and winners are paid automatically. Bets close in ${left} s.\n\nLive odds: ${oddsLine(market)}\n\nDEMO on Solana devnet, test SOL only.`,
    label: 'Bet',
    links: {
      actions: [
        ...SIDES.flatMap(side => STAKES.map(stake => ({
          type: 'transaction', label: `${sideLabel(side, round)} · ${stake} SOL`, href: `${base}?side=${side}&amount=${stake}`,
        }))),
        {
          type: 'transaction', label: 'Bet', href: `${base}?side={side}&amount={amount}`,
          parameters: [
            { type: 'radio', name: 'side', label: 'Side', required: true, options: SIDES.map(s => ({ label: sideLabel(s, round), value: s })) },
            { type: 'number', name: 'amount', label: 'SOL (test)', required: true, min: 0.001, max: 1 },
          ],
        },
      ],
    },
  };
}

async function buildBet(env: Env, account: Address, side: OddsSide, amount: bigint) {
  const market = await currentMarket(env);
  if (!market || !market.open) {
    return { error: 'Betting for this round has closed. A new round opens about every 80 seconds; refresh the card and try again.' };
  }
  const rpc = createSolanaRpc(env.RPC_URL || 'https://api.devnet.solana.com');
  if (account === market.round.host) return { error: 'Camera hosts cannot bet on their own camera.' };
  const [betAddress] = await findBetPda({ round: market.address, owner: account });
  const existing = await fetchMaybeBet(rpc, betAddress, confirmed);
  if (existing.exists && existing.data.side !== SIDE_ENUM[side]) {
    return { error: 'You already bet on another side of this round; you can only add to the same side.' };
  }
  const position = existing.exists ? existing.data.amount : 0n;
  const q = quote(poolsOf(market.round), side, amount, market.feeBps, position);
  const bettor = createNoopSigner(account);
  const ix = await getPlaceBetInstructionAsync({
    bettor, round: market.address, side: SIDE_ENUM[side], amount, minPayout: q.minPayout,
  });
  const { value: blockhash } = await rpc.getLatestBlockhash(confirmed).send();
  const message = pipe(
    createTransactionMessage({ version: 0 }),
    m => setTransactionMessageFeePayerSigner(bettor, m),
    m => setTransactionMessageLifetimeUsingBlockhash(blockhash, m),
    m => appendTransactionMessageInstructions([ix], m),
  );
  const transaction = getBase64EncodedWireTransaction(compileTransaction(message));
  return {
    transaction,
    message: `${sideLabel(side, market.round)} in round #${market.round.id}: ${sol(amount)} test SOL. If it wins now it pays ${sol(q.payout)} SOL (${q.multiplier.toFixed(2)}×). Rejected and not charged if the odds drop more than 10% before it lands.`,
  };
}

const FAUCET_LAMPORTS = 200_000_000n;
/** Every wallet can take test SOL once a day, whatever it holds. Kept in memory: a restart resets it. */
const FAUCET_WINDOW_MS = 24 * 3600_000;
const FAUCET_PER_IP = 10;
const dripsByAccount = new Map<string, number>();
const dripsByIp = new Map<string, number[]>();

/** When `account` can take test SOL again (ms since epoch), or undefined if it can now. */
function faucetNextAt(account: string, now = Date.now()) {
  const last = dripsByAccount.get(account);
  return last && now - last < FAUCET_WINDOW_MS ? last + FAUCET_WINDOW_MS : undefined;
}

/** Test SOL so anyone can play right away. Devnet only; limits are per wallet and per network. */
async function faucet(env: Env, account: Address, ip: string): Promise<{ status: number; message: string; signature?: string; nextAt?: number }> {
  if (!env.FAUCET_KEY) return { status: 503, message: 'The test SOL faucet is not set up.' };
  const now = Date.now();
  const nextAt = faucetNextAt(account, now);
  if (nextAt) return { status: 429, message: 'This wallet already took its test SOL today.', nextAt };
  const recent = (dripsByIp.get(ip) ?? []).filter(t => now - t < FAUCET_WINDOW_MS);
  if (recent.length >= FAUCET_PER_IP) return { status: 429, message: 'Too many requests from this network today. Try again tomorrow.' };
  const rpc = createSolanaRpc(env.RPC_URL || 'https://api.devnet.solana.com');
  const signer = await createKeyPairSignerFromBytes(new Uint8Array(JSON.parse(env.FAUCET_KEY) as number[]));
  const { value: own } = await rpc.getBalance(signer.address, confirmed).send();
  if (own < FAUCET_LAMPORTS + 1_000_000n) return { status: 503, message: 'The faucet is empty right now. Try again later.' };
  // Count the drip before sending, so a double click cannot get two.
  dripsByAccount.set(account, now);
  dripsByIp.set(ip, [...recent, now]);
  try {
    const { value: blockhash } = await rpc.getLatestBlockhash(confirmed).send();
    const message = pipe(
      createTransactionMessage({ version: 0 }),
      m => setTransactionMessageFeePayerSigner(signer, m),
      m => setTransactionMessageLifetimeUsingBlockhash(blockhash, m),
      m => appendTransactionMessageInstructions([
        getTransferSolInstruction({ source: signer, destination: account, amount: lamports(FAUCET_LAMPORTS) }),
      ], m),
    );
    const signed = await signTransactionMessageWithSigners(message);
    const signature = await rpc.sendTransaction(getBase64EncodedWireTransaction(signed),
      { encoding: 'base64', preflightCommitment: 'confirmed' }).send();
    return { status: 200, message: `Sent ${sol(FAUCET_LAMPORTS)} test SOL to your wallet.`, signature, nextAt: now + FAUCET_WINDOW_MS };
  } catch (error) {
    dripsByAccount.delete(account);
    dripsByIp.set(ip, recent);
    throw error;
  }
}

async function marketsJson(env: Env) {
  const market = await currentMarket(env);
  if (!market) return { round: null };
  const pools = poolsOf(market.round);
  const s = (v: bigint) => v.toString();
  return {
    demo: 'devnet, test SOL only',
    round: {
      id: s(market.round.id), address: market.address, camera: market.camera ?? null,
      rangeLo: market.round.rangeLo, rangeHi: market.round.rangeHi,
      status: RoundStatus[market.round.status], open: market.open,
      betsCloseAt: Number(market.round.betsCloseAt), windowEndAt: Number(market.round.windowEndAt),
      pools: { under: s(pools.under), range: s(pools.range), over: s(pools.over) },
      bettors: market.round.bettors, feeBps: market.feeBps,
      impliedProbability: impliedProbabilities(pools) ?? null,
      multiplier: currentMultipliers(pools, market.feeBps),
    },
  };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    // Behind a tunnel or proxy the worker sees http; the client used the forwarded scheme and host.
    const proto = request.headers.get('x-forwarded-proto') ?? url.protocol.replace(':', '');
    const origin = `${proto}://${request.headers.get('host') ?? url.host}`;
    if (request.method === 'OPTIONS') return new Response(null, { headers: ACTION_HEADERS });
    try {
      if (url.pathname === '/actions.json') {
        return json({ rules: [{ pathPattern: '/bet', apiPath: '/api/actions/bet' }, { pathPattern: '/api/actions/**', apiPath: '/api/actions/**' }] });
      }
      if (url.pathname === '/api/markets' && request.method === 'GET') {
        return json(await marketsJson(env), 200, { 'Cache-Control': 'no-store' });
      }
      if (url.pathname === '/api/faucet' && request.method === 'GET') {
        const account = url.searchParams.get('account');
        if (!account || !isAddress(account)) return json({ message: 'Missing or invalid wallet address.' }, 400);
        return json({ amount: sol(FAUCET_LAMPORTS), nextAt: faucetNextAt(account) ?? null }, 200, { 'Cache-Control': 'no-store' });
      }
      if (url.pathname === '/api/faucet' && request.method === 'POST') {
        const body = await request.json().catch(() => ({})) as { account?: string };
        if (!body.account || !isAddress(body.account)) return json({ message: 'Missing or invalid wallet address.' }, 400);
        const ip = request.headers.get('cf-connecting-ip') ?? request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';
        const { status, ...result } = await faucet(env, address(body.account), ip);
        return json(result, status);
      }
      if (url.pathname === '/api/actions/bet' && request.method === 'GET') {
        return json(card(env, await currentMarket(env), origin), 200, { 'Cache-Control': 'no-store' });
      }
      if (url.pathname === '/api/actions/bet' && request.method === 'POST') {
        const side = url.searchParams.get('side') as OddsSide;
        const amount = parseSol(url.searchParams.get('amount'));
        const body = await request.json().catch(() => ({})) as { account?: string };
        if (!SIDES.includes(side)) return json({ message: 'Pick Under, Range or Over.' }, 400);
        if (amount === undefined) return json({ message: 'Stake must be between 0.001 and 1 test SOL.' }, 400);
        if (!body.account || !isAddress(body.account)) return json({ message: 'Missing or invalid wallet address.' }, 400);
        const result = await buildBet(env, address(body.account), side, amount);
        if ('error' in result) return json({ message: result.error }, 400);
        return json({ type: 'transaction', transaction: result.transaction, message: result.message });
      }
      if (url.pathname === '/' || url.pathname === '/bet') {
        // Browsers opening the link land on the web app's Blink page, which renders this Action.
        void origin;
        return Response.redirect(`${env.SITE_URL || 'https://hsankc.github.io/Cross-line/'}#/blink`, 302);
      }
      return json({ message: 'Not found' }, 404);
    } catch (error) {
      return json({ message: `Crossline API error: ${(error as Error).message.slice(0, 160)}` }, 500);
    }
  },
};
