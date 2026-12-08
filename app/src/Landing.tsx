import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import useSWR from 'swr';
import { bytesToHex } from '../../client/src/index';
import { clipTitle } from './Cameras';
import type { Address } from '@solana/kit';
import { trafficStreams } from '../../client/src/live-video';
import { useCamera, useRounds } from './chain';
import { programAddress } from './config';
import { LivePlayer } from './LivePlayer';
import { isNearby, locationLabel } from './geo';
import { IntroMark, LogoMark } from './Logo';
import { FaucetCard } from './Faucet';
import { clipUrl, previewUrl, useCameraDirectory, useClipCatalog, useWorldClips, type Clip } from './media';
import { fetchHistory, historyUrl, usePlayers } from './players';
import { usePrefs, useT } from './prefs';
import type { MarketRound } from './statsData';
import type { MessageKey } from './i18n';
import { formatSol, phaseOf, useClock } from './round';

const clock = (seconds: number) => {
  const s = Math.max(0, Math.ceil(seconds));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};

/** Full-screen logo animation, once per browser session. */
export function Intro() {
  const t = useT();
  const [state, setState] = useState<'show' | 'leaving' | 'gone'>(() => {
    try {
      if (sessionStorage.getItem('crossline-intro') === 'seen') return 'gone';
    } catch {
      return 'gone';
    }
    return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'gone' : 'show';
  });
  useEffect(() => {
    if (state !== 'show') return;
    try {
      sessionStorage.setItem('crossline-intro', 'seen');
    } catch {
      // ignore
    }
    const leave = window.setTimeout(() => setState('leaving'), 2600);
    return () => window.clearTimeout(leave);
  }, [state]);
  useEffect(() => {
    if (state !== 'leaving') return;
    const done = window.setTimeout(() => setState('gone'), 600);
    return () => window.clearTimeout(done);
  }, [state]);
  if (state === 'gone') return null;
  return (
    <div className={`intro ${state}`} role="presentation" onClick={() => setState('leaving')}>
      <div className="intro-inner">
        <IntroMark />
        <div className="intro-word">Cross<b>line</b></div>
        <div className="intro-tag">{t('footer.tagline')}</div>
      </div>
      <button type="button" className="intro-skip" onClick={() => setState('leaving')}>{t('intro.skip')}</button>
    </div>
  );
}

const SIDES = [['under', 'side.Under'], ['range', 'side.Range'], ['over', 'side.Over']] as const;
const WIN_LABEL = { under: 'side.Under', range: 'side.Range', over: 'side.Over' } as const;

const reducedMotion = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** The counting segment [x1, y1, x2, y2] as fractions of the frame: the clip's angled line, or its legacy axis line. */
function countLine(clip: Clip): [number, number, number, number] {
  const line = (clip.count as { line?: number[] }).line;
  if (line?.length === 4 && line.every(Number.isFinite)) return line as [number, number, number, number];
  return clip.count.axis === 'x' ? [clip.count.pos, 0, clip.count.pos, 1] : [0, clip.count.pos, 1, clip.count.pos];
}

/** The gold line over the footage, where the detector counts: a steady stroke, a glow, and a light running along it. */
function CountLine({ clip }: { clip: Clip }) {
  const t = useT();
  const w = clip.width || 854;
  const h = clip.height || 480;
  const [x1, y1, x2, y2] = countLine(clip);
  const d = `M ${x1 * w} ${y1 * h} L ${x2 * w} ${y2 * h}`;
  return (
    <>
      <svg className="count-line" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true">
        <path className="cl-glow" d={d} />
        <path className="cl-base" d={d} />
        <path className="cl-run" d={d} pathLength={100} />
      </svg>
      {[[x1, y1], [x2, y2]].map(([x, y], i) => (
        <i key={i} className="cl-end" style={{ left: `${x * 100}%`, top: `${y * 100}%` }} aria-hidden="true" />
      ))}
      <span className="cl-label" style={{ left: `${((x1 + x2) / 2) * 100}%`, top: `${((y1 + y2) / 2) * 100}%` }} aria-hidden="true">{t('landing.lineHint')}</span>
    </>
  );
}

/** The live round as a card: the camera with its gold line, the phase and clock, and the three pools. */
function LiveStage() {
  const t = useT();
  const now = useClock(500);
  const { data } = useRounds();
  const catalog = useClipCatalog();
  // The newest round with the three-way pools (older layouts decode without them).
  const current = data?.rounds.find((r) => typeof r.data.poolRange === 'bigint')?.data;
  const camera = useCamera((current?.camera ?? programAddress) as Address);
  const stream = trafficStreams.find((s) => s.name === camera.data?.name);
  const live = stream && !isNearby(stream.country) ? stream : undefined;
  // DEMO replay rounds run on world clips: show the footage from before the counted window,
  // so the stage never gives the count away while betting is open.
  const world = useWorldClips();
  const worldClip = current && !live ? world.data?.find((c) => c.name === camera.data?.name) : undefined;
  const clip = current && !live ? worldClip ?? catalog.data?.find((c) => c.sha256?.toLowerCase() === bytesToHex(current.clipHash)) : undefined;
  const fallback = world.data?.[0] ?? catalog.data?.find((c) => !isNearby(c.country));
  const shown = clip && !isNearby(clip.country) ? clip : fallback;
  const loop = !reducedMotion() && shown?.preview ? previewUrl(shown) : undefined;
  const phase = current && data?.config ? phaseOf(current, now, data.config.challengeSecs) : undefined;
  const place = live ? locationLabel(live.city, live.country)
    : shown ? (shown.city === 'Undisclosed' ? clipTitle(shown, t) : locationLabel(shown.city, shown.country)) : t('landing.noRound');
  const pools = current ? { under: current.poolUnder, range: current.poolRange, over: current.poolOver } : undefined;
  const total = pools ? pools.under + pools.range + pools.over : 0n;
  const ratio = !live && shown?.width && shown.height ? `${shown.width} / ${shown.height}` : '16 / 9';
  return (
    <Link to="/live" className="stage" aria-label={`${t('landing.ctaLive')}: ${place}`}>
      <div className="stage-media" style={{ aspectRatio: ratio }}>
        {live ? <LivePlayer camera={live} bare /> : <>
          {loop ? <video key={loop} src={loop} autoPlay loop muted playsInline aria-hidden="true" tabIndex={-1} />
            : shown && <video src={`${clipUrl(shown)}#t=0.1`} preload="metadata" muted playsInline aria-hidden="true" tabIndex={-1} />}
          {shown && <CountLine clip={shown} />}
        </>}
        <div className="stage-top">
          <span className="chip live"><i />{phase ? t(`phase.${phase.label}` as MessageKey) : t('live.live')}
            {current && phase?.endsAt !== undefined && <b className="stage-clock">{clock(phase.endsAt - now)}</b>}
          </span>
          {current && <span className="chip stage-range">{current.rangeLo}–{current.rangeHi}</span>}
        </div>
        <div className="stage-place"><span>{t('landing.now')}</span><strong>{place}</strong></div>
      </div>
      {pools && (
        <div className="stage-pools">
          {SIDES.map(([side, label]) => (
            // Each side's width follows its share of the pool, with a floor so the label always fits.
            <div key={side} className={`stage-pool ${side}`}
              style={{ flexGrow: total > 0n ? Math.max(0.22, Number(pools[side] * 1000n / total) / 1000) : 1 }}>
              <span>{t(label)}</span><strong>{formatSol(pools[side])} SOL</strong>
            </div>
          ))}
        </div>
      )}
    </Link>
  );
}

/** Night traffic behind the hero: headlights drift right, tail lights left. Decorative; off with reduced motion. */
function Trails() {
  return (
    <div className="trails" aria-hidden="true">
      {Array.from({ length: 9 }, (_, i) => <i key={i} />)}
    </div>
  );
}

/** Counts up to a number once it is known, and eases to new values after that. */
function useCountUp(target: number | undefined, ms = 1400) {
  const [value, setValue] = useState(0);
  const shown = useRef(0);
  useEffect(() => {
    if (target === undefined) return;
    if (reducedMotion()) { shown.current = target; setValue(target); return; }
    const from = shown.current;
    const start = performance.now();
    let frame = 0;
    const tick = (time: number) => {
      const p = Math.min(1, (time - start) / ms);
      const next = Math.round(from + (target - from) * (1 - (1 - p) ** 3));
      shown.current = next;
      setValue(next);
      if (p < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, ms]);
  return value;
}

function Fact({ label, value, to, suffix = '' }: { label: string; value: number | undefined; to?: string; suffix?: string }) {
  const n = useCountUp(value);
  const text = value === undefined ? '–' : `${n.toLocaleString()}${suffix}`;
  return <div><dt>{label}</dt><dd>{to ? <Link to={to}>{text}</Link> : text}</dd></div>;
}

/** Latest settled rounds from the open market history, scrolling past like a stock ticker. */
function ResultsTicker({ rounds, places }: { rounds: MarketRound[] | undefined; places: Map<string, string> }) {
  const t = useT();
  const { lang } = usePrefs();
  const latest = (rounds ?? []).filter((r) => r.count !== null).slice(-18).reverse();
  if (latest.length < 4) return null;
  const items = latest.map((r) => {
    const pool = r.pools.reduce((a, b) => a + b, 0) / 1e9;
    return (
      <>
        <b className="tk-place">{places.get(r.cam) ?? r.cam}</b>
        <span className="tk-count">{r.count}</span>
        <span className="tk-unit">{t('landing.tickerVehicles')}</span>
        <span className="tk-range">{r.lo}–{r.hi}</span>
        <span className={`tk-win ${r.win ?? 'void'}`}>{r.win ? t('landing.tickerWon', { side: t(WIN_LABEL[r.win]) }) : t('landing.tickerVoid')}</span>
        {pool > 0 && <span className="tk-pool">{pool.toLocaleString(lang, { maximumFractionDigits: 2 })} SOL</span>}
      </>
    );
  });
  return (
    <section className="ticker" aria-label={t('landing.ticker')}>
      <Link to="/stats" className="ticker-label"><i className="live-dot" aria-hidden="true" />{t('landing.ticker')}</Link>
      <div className="ticker-window">
        <ul className="ticker-track">
          {items.map((item, i) => <li key={latest[i].id}>{item}</li>)}
          {items.map((item, i) => <li key={`again-${latest[i].id}`} aria-hidden="true">{item}</li>)}
        </ul>
      </div>
    </section>
  );
}

/** Fades sections in as they scroll into view (skipped when the user prefers reduced motion). */
function useReveal() {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const items = root.current?.querySelectorAll('.reveal') ?? [];
    if (reducedMotion()) { items.forEach((el) => el.classList.add('in')); return; }
    const observer = new IntersectionObserver((entries) => entries.forEach((entry) => {
      if (entry.isIntersecting) { entry.target.classList.add('in'); observer.unobserve(entry.target); }
    }), { threshold: 0.12 });
    items.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);
  return root;
}

export function Landing() {
  const t = useT();
  const revealRoot = useReveal();
  const { rows } = useCameraDirectory();
  const catalog = useClipCatalog();
  const world = useWorldClips();
  const history = useSWR(historyUrl, fetchHistory, { refreshInterval: 60_000 });
  // Live cameras in rotation, and how many countries they span.
  const cameras = trafficStreams.length || rows.length || catalog.data?.length || 0;
  const countries = new Set(trafficStreams.map((s) => s.country)).size || new Set((catalog.data ?? []).map((c) => c.country).filter((c) => c && c !== 'XX')).size;
  const places = new Map<string, string>([
    ...(catalog.data ?? []).map((c) => [c.name, c.city] as const),
    ...trafficStreams.map((s) => [s.name, s.city] as const),
    ...(world.data ?? []).map((c) => [c.name, c.city] as const),
  ]);
  const settled = history.data?.rounds.filter((r) => r.count !== null).length;
  const steps = [1, 2, 3, 4] as const;
  const ways = [
    [1, '/live', 'M3 12h4l3-8 4 16 3-8h4'],
    [2, '/blink', 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1'],
    [3, '/stats', 'M4 4v16h16M8 15l4-4 3 2 5-6'],
    [4, '/agents', 'M5 8h14v11H5zM12 5v3M2 12v3M22 12v3M9 12v1M15 12v1M10 16h4'],
  ] as const;
  const players = usePlayers();
  return (
    <div className="landing" ref={revealRoot}>
      <section className="hero">
        <Trails />
        <div className="hero-copy">
          <p className="hero-status"><i className="live-dot" aria-hidden="true" />{t('landing.eyebrow')}</p>
          <h1>{t('landing.title')}</h1>
          <p className="lead">{t('landing.lead')}</p>
          <div className="hero-cta">
            <Link className="btn primary-btn" to="/live">{t('landing.ctaLive')}</Link>
            <Link className="btn ghost-btn" to="/how">{t('landing.ctaHow')}</Link>
          </div>
          <FaucetCard />
        </div>
        <div className="hero-visual">
          <LiveStage />
        </div>
        <dl className="hero-facts">
          <Fact label={t('landing.stat.rounds')} value={settled} to="/stats" />
          <Fact label={t('landing.stat.cameras')} value={cameras || undefined} to="/cameras" />
          <Fact label={t('landing.stat.countries')} value={countries || undefined} />
          {players?.wallets ? <Fact label={t('landing.stat.players')} value={players.wallets} to="/leaderboard" /> : null}
          <div><dt>{t('landing.stat.round')}</dt><dd>{t('landing.stat.roundValue')}</dd></div>
          <Fact label={t('landing.stat.fee')} value={2} suffix="%" />
        </dl>
      </section>

      <ResultsTicker rounds={history.data?.rounds} places={places} />

      <section className="band reveal">
        <h2 className="section-title">{t('landing.steps.title')}</h2>
        <div className="track">
          <div className="track-rail" aria-hidden="true"><i className="track-fill" /><i className="track-car" /></div>
          <ol className="track-steps">
            {steps.map((n) => (
              <li key={n} className={`lcard step-card n${n}`}>
                <span className={`track-node n${n}`} aria-hidden="true" />
                <span className="step-no">0{n}</span>
                <h3>{t(`landing.step${n}.title`)}</h3>
                <p>{t(`landing.step${n}.text`)}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="band reveal">
        <div className="band-head">
          <h2 className="section-title">{t('landing.ways.title')}</h2>
          <p>{t('landing.ways.lead')}</p>
        </div>
        <ul className="ways">
          {ways.map(([n, path, icon]) => (
            <li key={path}>
              <Link to={path} className="lcard way-card">
                <span className="way-icon" aria-hidden="true">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={icon} /></svg>
                </span>
                <h3>{t(`landing.ways${n}.title`)}</h3>
                <p>{t(`landing.ways${n}.text`)}</p>
                <span className="text-link">{t(`landing.ways${n}.link`)}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className="band money reveal">
        <div className="money-split">
          <h2 className="section-title">{t('landing.biz.title')}</h2>
          <p>{t('landing.biz.lead')}</p>
          <FeeSplit />
        </div>
        <div className="money-notes">
          <h2 className="section-title">{t('landing.why.title')}</h2>
          <dl>
            {([1, 2, 3, 4] as const).map((n) => (
              <div key={n} className="lcard"><dt>{t(`landing.why${n}.title`)}</dt><dd>{t(`landing.why${n}.text`)}</dd></div>
            ))}
          </dl>
        </div>
      </section>

      <section className="host-cta reveal">
        <LogoMark size={40} />
        <div>
          <h2>{t('landing.host.title')}</h2>
          <p>{t('landing.host.text')}</p>
        </div>
        <Link className="btn primary-btn" to="/host">{t('landing.host.cta')}</Link>
      </section>
    </div>
  );
}

/** A 10 SOL pool, drawn to scale: what goes to the winners and where the 2% fee goes. */
function FeeSplit() {
  const t = useT();
  return (
    <figure className="fee">
      <svg className="fee-chart" viewBox="0 0 100 28" preserveAspectRatio="none" aria-hidden="true">
        <rect className="fee-winners" x="0" y="0" width="97.7" height="7" />
        <rect className="fee-cut" x="98" y="0" width="2" height="7" />
        <polygon className="fee-link" points="98,7 100,7 100,20 50,20" />
        <rect className="fee-treasury" x="50" y="20" width="39.7" height="7" />
        <rect className="fee-host" x="90" y="20" width="10" height="7" />
      </svg>
      <figcaption>
        <ul className="fee-legend">
          <li><i className="fee-winners" /><b>9.8 SOL</b> {t('landing.fee.winners')}</li>
          <li><i className="fee-treasury" /><b>0.16 SOL</b> {t('landing.fee.treasury')}</li>
          <li><i className="fee-host" /><b>0.04 SOL</b> {t('landing.fee.host')}</li>
        </ul>
        <p className="muted small">{t('landing.fee.note')}</p>
      </figcaption>
    </figure>
  );
}
