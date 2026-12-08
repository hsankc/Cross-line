// The live show: one global round at a time on a rotating camera (lead-owned).
// Reads the latest round from devnet, plays that camera's live stream inside
// GameScreen, shows bets of the open round, the live count (SSE, display only)
// and lets a connected wallet bet Under / Range / Over.
import { useEffect, useRef, useState } from 'react';
import useSWR from 'swr';
import { getBase64Encoder, isAddress, type Address } from '@solana/kit';
import { useConnectedWallet } from '@solana/kit-plugin-wallet/react';
import {
  getBetDecoder, getBetSize, getPlaceBetInstructionAsync, quote, RoundStatus, Side, type Bet, type Round,
} from '../../client/src/index';
import { fill, gameText } from './gameText';
import { expectedPayout, formatSol } from './round';
import { trafficStreams, type TrafficStream } from '../../client/src/live-video';
import { useCamera, useExistingBet, useMyBet, useRounds } from './chain';
import { blinkPageUrl, preview, programAddress } from './config';
import { GameScreen, type GameBet, type GameRound, type Outcome } from './GameScreen';
import { LivePlayer } from './LivePlayer';
import { useBlinkBase, useEvidence, useWorldClips } from './media';
import { Replay } from './Replay';
import { RoundBumper } from './RoundBumper';
import { isNearby } from './geo';
import { WorldTransition } from './WorldTransition';
import { walletClient } from './wallet-client';
import { InlineError, useTransaction } from './Wallet';
import { Winnings } from './Bets';
import { usePrefs, useT } from './prefs';
import { drawResultCard } from './resultCard';
import { ReportDialog, type ReportContext } from './Report';

const SIDE_OF: Record<Outcome, Side> = { under: Side.Under, range: Side.Range, over: Side.Over };
const OUTCOME_OF: Record<number, Outcome> = { [Side.Under]: 'under', [Side.Range]: 'range', [Side.Over]: 'over' };

/** Where a round's camera is: a live stream or a DEMO world clip. */
type Spot = { id: string; city: string; country: string; lat: number; lon: number; tz: string };
// Map position and time zone come with each stream in the catalog.
const placeOf = (s?: TrafficStream) => (s ? { lat: s.lat, lon: s.lon, tz: s.tz } : undefined);
const localTime = (tz: string) => new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: tz }).format(new Date());
const toSol = (lamports: bigint) => Number(lamports) / 1e9;

/** Bets of one round (owner, side, amount) via getProgramAccounts. */
function useRoundBets(round: Address | undefined) {
  return useSWR(!preview && round ? ['round-bets', round] as const : null, async ([, address]) => {
    const accounts = await walletClient.rpc.getProgramAccounts(programAddress, {
      commitment: 'confirmed', encoding: 'base64',
      filters: [{ dataSize: BigInt(getBetSize()) }, { memcmp: { offset: 8n, bytes: address, encoding: 'base58' } }],
    }).send();
    const decoder = getBetDecoder();
    const base64 = getBase64Encoder();
    return accounts.map(({ account }) => decoder.decode(base64.encode(account.data[0])))
      .sort((a, b) => Number(b.placedAt - a.placedAt))
      .map((bet): GameBet => ({ owner: bet.owner, outcome: OUTCOME_OF[bet.side], amount: toSol(bet.amount) }));
  }, { refreshInterval: 8000, dedupingInterval: 5000 });
}

/** Display-only live count of the open round from the oracle's SSE feed. */
// The oracle publishes its tunnel URL to the evidence branch; the URL changes
// when the tunnel reconnects, so on error we re-read it and reconnect.
const ENDPOINT = 'https://raw.githubusercontent.com/hsankc/Cross-line/evidence/live/endpoint.json';
// The contents API is not CDN-cached (raw is cached ~5 min); 60 requests/h per viewer IP, so retries are spaced.
const API_ENDPOINT = 'https://api.github.com/repos/hsankc/Cross-line/contents/live/endpoint.json?ref=evidence';
const SSE_HOST = /^https:\/\/[a-z0-9-]+\.(trycloudflare\.com|lhr\.life|app\.lhr\.life)\//;
function useLiveCount(roundId: string | undefined) {
  const [count, setCount] = useState<number>();
  useEffect(() => {
    setCount(undefined);
    if (!roundId || preview) return;
    let source: EventSource | undefined;
    let stopped = false;
    let retry: number | undefined;
    const connect = async () => {
      try {
        const read = async (url: string, headers?: HeadersInit) => {
          const res = await fetch(url, { cache: 'no-store', headers });
          if (!res.ok) throw new Error(String(res.status));
          return (await res.json()) as { sse?: string };
        };
        const { sse } = await read(API_ENDPOINT, { Accept: 'application/vnd.github.raw+json' })
          .catch(() => read(`${ENDPOINT}?t=${Date.now()}`));
        if (!sse || !SSE_HOST.test(sse) || stopped) throw new Error('bad endpoint');
        source = new EventSource(sse);
        source.onmessage = ({ data }) => {
          try {
            const event = JSON.parse(data) as { round?: string; count?: number };
            if (event.round === roundId && Number.isSafeInteger(event.count)) setCount(event.count);
          } catch {
            // untrusted display data
          }
        };
        source.onerror = () => {
          source?.close();
          if (!stopped) retry = window.setTimeout(connect, 60_000);
        };
      } catch {
        if (!stopped) retry = window.setTimeout(connect, 60_000);
      }
    };
    void connect();
    return () => {
      stopped = true;
      window.clearTimeout(retry);
      source?.close();
    };
  }, [roundId]);
  return count;
}

function phaseOf(round: Round, now: number): Pick<GameRound, 'phase' | 'endsAt' | 'startedAt'> {
  const close = Number(round.betsCloseAt);
  const end = Number(round.windowEndAt);
  if (round.status === RoundStatus.Open) {
    if (now < close) return { phase: 'betting', endsAt: close, startedAt: Number(round.createdAt) };
    if (now < end) return { phase: 'counting', endsAt: end, startedAt: close };
    return { phase: 'waiting' };
  }
  // Keep the result up until the next round opens (devnet can take a while to open it).
  return { phase: 'result' };
}

/** Result of the round that just ended, with the wallet's own win or loss, a share card and a problem report. */
function RoundToast({ round, mine, cameraTitle, city, line, onReport, onClose }: {
  round: Round;
  mine?: Bet | null;
  cameraTitle?: string;
  city?: string;
  line?: [number, number, number, number];
  onReport: () => void;
  onClose: () => void;
}) {
  const { lang } = usePrefs();
  const g = gameText[lang];
  const id = round.id.toString();
  const voided = round.status === RoundStatus.Void;
  const outcome = round.winningSide.__option === 'Some' ? OUTCOME_OF[round.winningSide.value] : undefined;
  const payout = mine ? expectedPayout(round, mine.side, mine.amount) ?? 0n : 0n;
  const mineSide = mine ? OUTCOME_OF[mine.side] : undefined;
  const tone = voided ? 'void' : mine ? (payout > 0n ? 'win' : 'lose') : 'watch';
  const multiplier = mine && payout > 0n && mine.amount > 0n
    ? `${(Number((payout * 100n) / mine.amount) / 100).toFixed(2)}×` : undefined;
  const [cardBusy, setCardBusy] = useState(false);
  const [cardFailed, setCardFailed] = useState(false);
  const place = [cameraTitle, city && !cameraTitle?.includes(city) ? city : undefined].filter(Boolean).join(' · ');
  const rule = { under: `≤ ${round.rangeLo - 1}`, range: `${round.rangeLo}–${round.rangeHi}`, over: `≥ ${round.rangeHi + 1}` };

  function shareText() {
    if (mine && payout > 0n && outcome) return fill(g.shareWon, { id, outcome: g[outcome], sol: formatSol(payout) });
    if (mineSide && outcome) return fill(g.shareLost, { id, count: String(round.count), mine: g[mineSide], outcome: g[outcome] });
    return fill(g.shareBet, { id, count: String(round.count), outcome: outcome ? g[outcome] : '' });
  }

  /** A 1080x1080 card with the camera picture: shared as a file where possible, else downloaded and posted to X. */
  async function shareCard() {
    if (!outcome || cardBusy) return;
    const text = shareText();
    const url = `${location.origin}${location.pathname}#/rounds/${id}`;
    const filename = `crossline-round-${id}.png`;
    const supportsFileShare = (file: File) => typeof navigator.share === 'function' && navigator.canShare?.({ files: [file] });
    let postTab: Window | null = null;
    setCardBusy(true);
    setCardFailed(false);
    try {
      // Reserve the fallback tab while the click still has user activation.
      if (!supportsFileShare(new File([], filename, { type: 'image/png' }))) {
        postTab = window.open('about:blank', '_blank');
        if (postTab) postTab.opener = null;
      }
      const blob = await drawResultCard({
        roundId: id, cameraTitle, city, count: round.count, rangeLo: round.rangeLo, rangeHi: round.rangeHi,
        winner: outcome, voided, lang, line,
        mine: mineSide ? { side: mineSide, payoutSol: payout > 0n ? formatSol(payout) : undefined, multiplier } : undefined,
        snapshot: document.querySelector<HTMLVideoElement>('.gs-stage video'),
      });
      const file = new File([blob], filename, { type: 'image/png' });
      if (supportsFileShare(file)) {
        try {
          await navigator.share({ files: [file], text, url });
          return;
        } catch (error) {
          if (error instanceof DOMException && error.name === 'AbortError') return;
        }
      }
      const objectUrl = URL.createObjectURL(file);
      const download = document.createElement('a');
      download.href = objectUrl;
      download.download = filename;
      document.body.append(download);
      download.click();
      download.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 30_000);
      const intent = `https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`;
      if (postTab && !postTab.closed) {
        postTab.location.replace(intent);
        postTab = null;
      } else {
        window.open(intent, '_blank', 'noopener,noreferrer');
      }
    } catch {
      setCardFailed(true);
    } finally {
      postTab?.close();
      setCardBusy(false);
    }
  }

  return (
    <div className={`gs-result gs-toast rc rc-${tone}`} role="status">
      <button type="button" className="rc-close" onClick={onClose} aria-label={g.close} title={g.close}>×</button>
      <div className="rc-body">
        <div className="rc-head">
          <span className="rc-round">{fill(g.roundOf, { id })}</span>
          {place && <span className="rc-place">{place}</span>}
        </div>
        {voided ? <div className="rc-count"><strong>–</strong><span>{g.voided}</span></div> : (
          <div className="rc-count"><strong>{round.count}</strong><span>{round.count === 1 ? g.cardCrossedOne : g.cardCrossed}</span></div>
        )}
        {!voided && (
          <div className="rc-bar">
            {(['under', 'range', 'over'] as const).map((side) => (
              <span key={side} className={`rc-seg rc-${side}${side === outcome ? ' win' : ''}${side === mineSide ? ' mine' : ''}`}>
                <b>{g[side]}</b><small>{rule[side]}</small>
              </span>
            ))}
          </div>
        )}
        {mine ? (
          <div className="rc-mine">
            {voided ? fill(g.refunded, { sol: formatSol(mine.amount) })
              : payout > 0n ? <>{fill(g.youWon, { sol: formatSol(payout) })}{multiplier && <small>{multiplier}</small>}</>
                : fill(g.youLost, { sol: formatSol(mine.amount) })}
          </div>
        ) : <div className="rc-quiet">{voided ? g.cardVoid : g.noBet}</div>}
        <div className="rc-actions">
          {!voided && outcome && (
            <button type="button" className="rc-btn primary" onClick={() => void shareCard()} disabled={cardBusy}>
              {cardBusy ? g.cardBusy : g.cardShare}
            </button>
          )}
          <a className="rc-btn" href={`#/rounds/${id}`}>{g.proof}</a>
          <button type="button" className="rc-btn" onClick={onReport}>{g.report}</button>
        </div>
        {cardFailed && <span className="rc-error">{g.cardError}</span>}
      </div>
    </div>
  );
}

export function LiveGame() {
  const t = useT();
  const { base: blinkBase } = useBlinkBase();
  const g = gameText[usePrefs().lang];
  const [now, setNow] = useState(() => Date.now() / 1000);
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now() / 1000), 500);
    return () => window.clearInterval(id);
  }, []);
  const { data, mutate } = useRounds();
  // Rounds created before the v3 upgrade decode without range fields: skip them.
  const v3 = (data?.rounds ?? []).filter((r) => Number.isFinite(r.data.rangeLo) && Number.isFinite(r.data.rangeHi) && typeof r.data.poolRange === 'bigint');
  const current = v3[0];
  // Between rounds, driven by the clock rather than by how fast the oracle settles:
  //   counted (Crossline bumper, at least 3 s and until the result is on-chain)
  //   -> result (9 s, stage covered, the next camera stays hidden)
  //   -> next (Crossline bumper with the new round's number and city, 2.6 s) -> map flies -> play.
  const prev = v3[1];
  const currentId = current?.data.id.toString();
  const endedRound = current && now >= Number(current.data.windowEndAt) ? current
    : prev && now - Number(prev.data.windowEndAt) < 45 ? prev : undefined;
  const endedId = endedRound?.data.id.toString();
  const endedSettled = Boolean(endedRound && endedRound.data.status !== RoundStatus.Open);
  const [seenSettled, setSeenSettled] = useState<{ id: string; at: number }>();
  useEffect(() => {
    if (endedId && endedSettled && seenSettled?.id !== endedId) setSeenSettled({ id: endedId, at: Date.now() / 1000 });
  }, [endedId, endedSettled]); // eslint-disable-line react-hooks/exhaustive-deps
  const resultStart = endedRound && seenSettled && seenSettled.id === endedId
    ? Math.max(seenSettled.at, Number(endedRound.data.windowEndAt) + 3) : Infinity;
  const newerRound = Boolean(endedRound && current && endedId !== currentId);
  // A round that never settles (the oracle restarted; it is voided later) does not hold up the next one.
  const stuck = newerRound && !endedSettled && now - Number(endedRound!.data.windowEndAt) > 15;
  // The player can close the result card; when the next round is already open, the game goes straight to it.
  const [closedResult, setClosedResult] = useState<string>();
  const resultClosed = Boolean(endedId && closedResult === endedId);
  const between: 'play' | 'counted' | 'result' | 'next' = !endedRound || stuck ? 'play'
    : now < resultStart ? 'counted'
    : resultClosed && newerRound ? 'play'
    : now < resultStart + 9 || !newerRound ? 'result'
    : now < resultStart + 11.6 ? 'next' : 'play';
  // The stage and the bet panel stay on the round that just ended until its result has been shown. The oracle
  // opens the next round right after settling; it only appears after the result, with its own bumper.
  const staged = (between === 'counted' || between === 'result') && endedRound ? endedRound : current;
  const round = staged?.data;
  const camera = useCamera((round?.camera ?? programAddress) as Address);
  const stream = trafficStreams.find((s) => s.name === camera.data?.name);
  const world = useWorldClips();
  const clip = world.data?.find((c) => c.name === camera.data?.name);
  const evidence = useEvidence(clip, Boolean(clip));
  const spot: Spot | undefined = clip ? { id: clip.id, city: clip.city, country: clip.country, lat: clip.lat, lon: clip.lon, tz: clip.tz }
    : stream ? { id: stream.id, city: stream.city, country: stream.country, ...placeOf(stream)! } : undefined;
  const hidden = isNearby(spot?.country);
  const bets = useRoundBets(staged?.address);
  const liveCount = useLiveCount(round?.id.toString());
  const wallet = useConnectedWallet(walletClient);
  const owner = wallet?.account.address && isAddress(wallet.account.address) ? wallet.account.address : undefined;
  const existing = useExistingBet((staged?.address ?? programAddress) as Address, owner);
  const tx = useTransaction();
  const [report, setReport] = useState<ReportContext>();
  const shownRound = between === 'result' ? endedRound : undefined;
  // The stage shows the ended round's camera while its result is up (kept general in case it differs).
  const resultCamera = useCamera(shownRound?.data.camera ?? round?.camera ?? programAddress);
  const resultUsesCurrentCamera = shownRound?.data.camera === round?.camera;
  const resultCameraName = resultUsesCurrentCamera ? camera.data?.name : resultCamera.data?.name;
  const resultClip = resultUsesCurrentCamera ? clip : world.data?.find((c) => c.name === resultCameraName);
  const resultStream = resultUsesCurrentCamera ? stream : trafficStreams.find((s) => s.name === resultCameraName);
  const resultPlace = resultUsesCurrentCamera ? spot : resultClip ?? resultStream;
  const resultHidden = isNearby(resultPlace?.country);
  const myBet = useMyBet(endedRound?.address, owner);
  // A bet (or its error) belongs to one round: clear it when the next round opens.
  const roundKey = current?.address;
  useEffect(() => { tx.reset(); }, [roundKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // World-map transition whenever the camera changes.
  const lastSpot = useRef<Spot | undefined>(undefined);
  const [transition, setTransition] = useState<{ from?: Spot; to: Spot }>();
  useEffect(() => {
    if (!spot || spot.id === lastSpot.current?.id) return;
    setTransition({ from: lastSpot.current, to: spot });
    lastSpot.current = spot;
  }, [spot?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!round || !data?.config) {
    return <section className="panel empty"><h1>{t('live.title')}</h1><p>{t('live.empty')}</p></section>;
  }
  const phase = phaseOf(round, now);
  const history = v3.slice(1).reverse()
    .filter((r) => r.data.status === RoundStatus.Settled).map((r) => r.data.count);
  const place = spot;
  // DEMO clips: the count follows the published evidence, in step with the clip.
  const crossings = evidence.data?.result.crossings;
  const clipCount = clip && crossings && phase.phase === 'counting'
    ? crossings.filter((c) => c.t <= now - Number(round.betsCloseAt)).length : undefined;
  const canBet = phase.phase === 'betting' && !!owner && owner !== round.host && existing.data === false && !hidden && !tx.pending && !tx.signature;
  const betLabel = !owner ? t('slip.connect') : owner === round.host ? t('slip.host') : existing.data || tx.signature ? t('slip.placed')
    : tx.pending ? t('slip.confirm') : hidden ? t('live.hiddenNotice') : undefined;

  async function onBet(outcome: Outcome, amountSol: number) {
    if (!current || !owner) return;
    const lamports = BigInt(Math.round(amountSol * 1e9));
    await tx.submit(async () => {
      // Price protection: rejected on chain if other bets push the payout more than 10% below this quote.
      const pools = { under: current.data.poolUnder, range: current.data.poolRange, over: current.data.poolOver };
      const { minPayout } = quote(pools, outcome, lamports, data?.config?.feeBps ?? 0);
      const ix = await getPlaceBetInstructionAsync({ bettor: walletClient.identity, round: current.address, side: SIDE_OF[outcome], amount: lamports, minPayout });
      const sent = await walletClient.sendTransaction([ix]);
      return sent.context.signature;
    });
    void Promise.allSettled([existing.mutate(), bets.mutate(), mutate()]);
  }

  const gameRound: GameRound = {
    id: round.id.toString(),
    lo: round.rangeLo,
    hi: round.rangeHi,
    ...phase,
    pools: { under: toSol(round.poolUnder), range: toSol(round.poolRange), over: toSol(round.poolOver) },
    bettors: round.bettors,
    // Show the counter from the first second of counting (the stream only sends changes).
    liveCount: clipCount ?? liveCount ?? (phase.phase === 'counting' ? 0 : undefined),
    // The result card (RoundToast) shows the outcome and the wallet's win or loss.
    result: undefined,
  };

  return (
    <>
    <Winnings />
    <GameScreen
      camera={{
        name: clip?.title ?? stream?.title ?? camera.data?.name ?? '',
        city: hidden ? t('live.hiddenTitle') : spot?.city ?? '—',
        country: spot ? `${spot.country} · ${localTime(spot.tz)}` : '',
        attribution: clip ? `DEMO · ${t('live.recordedClip')} · ${clip.attribution}` : stream?.attribution,
      }}
      badge={clip ? (phase.phase === 'betting' ? t('live.previewBadge') : 'Demo') : undefined}
      round={gameRound}
      feeBps={data.config.feeBps}
      bets={bets.data ?? []}
      history={history}
      canBet={canBet}
      busy={tx.pending}
      betLabel={betLabel}
      blinkUrl={blinkBase ? blinkPageUrl() : undefined}
      onBet={(o, s) => void onBet(o, s)}
    >
      {clip && !hidden ? <Replay clip={clip} overlay={evidence.data} startsAt={Number(round.betsCloseAt)} endsAt={Number(round.windowEndAt)} preview />
        : stream && !hidden ? <LivePlayer camera={stream} bare /> : <div className="poster">{hidden ? t('live.feedHidden') : t('live.feedUnavailable')}</div>}
      {/* The map flies to the new camera once the last result has had its few seconds. */}
      {transition && place && between === 'play' && (
        <WorldTransition
          key={transition.to.id}
          from={transition.from}
          to={transition.to}
          onDone={() => setTransition(undefined)}
        />
      )}
      {between === 'counted' && <RoundBumper key={`end-${endedId}`} title={g.counted} subtitle={g.settling} />}
      {between === 'result' && shownRound && !resultClosed && (
        <div className="gs-intermission">
          <RoundToast key={endedId} round={shownRound.data} mine={myBet.data}
            cameraTitle={resultHidden ? undefined : resultClip?.title ?? resultStream?.title ?? resultCameraName}
            city={resultHidden ? undefined : resultPlace?.city}
            line={resultHidden ? undefined : resultStream?.zone.line ?? resultClip?.count?.line}
            onReport={() => setReport({
              roundId: shownRound.data.id.toString(), camera: resultClip?.title ?? resultStream?.title ?? resultCameraName,
              count: shownRound.data.status === RoundStatus.Settled ? shownRound.data.count : undefined,
              outcome: shownRound.data.winningSide.__option === 'Some' ? OUTCOME_OF[shownRound.data.winningSide.value] : undefined,
              wallet: owner,
            })}
            onClose={() => setClosedResult(endedId)} />
        </div>
      )}
      {between === 'next' && (
        <RoundBumper key={`start-${currentId}`} title={fill(g.roundStart, { id: currentId ?? '' })}
          subtitle={hidden ? t('live.hiddenTitle') : spot ? `${spot.city} · ${spot.country}` : undefined} />
      )}
    </GameScreen>
    <button type="button" className="report-open" onClick={() => setReport({
      roundId: round.id.toString(), camera: clip?.title ?? stream?.title ?? camera.data?.name,
      count: round.status === RoundStatus.Settled ? round.count : undefined, wallet: owner,
    })}>{g.reportShort}</button>
    {report && <ReportDialog context={report} onClose={() => setReport(undefined)} />}
    <InlineError error={tx.error} fallback="wallet.transactionError" />
    </>
  );
}
