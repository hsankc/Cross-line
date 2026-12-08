import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { bytesToHex } from '../../client/src/index';
import { clipTitle } from './Cameras';
import type { Address } from '@solana/kit';
import { trafficStreams } from '../../client/src/live-video';
import { useCamera, useRounds } from './chain';
import { programAddress } from './config';
import { LivePlayer } from './LivePlayer';
import { isNearby, locationLabel } from './geo';
import { IntroMark, LogoMark } from './Logo';
import { clipUrl, previewUrl, useCameraDirectory, useClipCatalog, useWorldClips } from './media';
import { usePlayers } from './players';
import { useT } from './prefs';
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

/** The live round, wide: the camera with its gold line, the phase and clock, and the three pools. */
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
  const fallback = catalog.data?.find((c) => !isNearby(c.country));
  const shown = clip && !isNearby(clip.country) ? clip : fallback;
  const still = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const loop = !still && shown && shown === worldClip ? previewUrl(shown) : undefined;
  const phase = current && data?.config ? phaseOf(current, now, data.config.challengeSecs) : undefined;
  const place = live ? locationLabel(live.city, live.country)
    : shown ? (shown.city === 'Undisclosed' ? clipTitle(shown, t) : locationLabel(shown.city, shown.country)) : t('landing.noRound');
  const pools = current ? { under: current.poolUnder, range: current.poolRange, over: current.poolOver } : undefined;
  const total = pools ? pools.under + pools.range + pools.over : 0n;
  return (
    <Link to="/live" className="stage" aria-label={`${t('landing.ctaLive')}: ${place}`}>
      <div className="stage-media">
        {live ? <LivePlayer camera={live} bare /> : <>
          {loop ? <video key={loop} src={loop} autoPlay loop muted playsInline aria-hidden="true" tabIndex={-1} />
            : shown && <video src={`${clipUrl(shown)}#t=0.1`} preload="metadata" muted playsInline aria-hidden="true" tabIndex={-1} />}
          <svg className="stage-line" viewBox="0 0 100 56" preserveAspectRatio="none" aria-hidden="true">
            <line x1="0" y1="34" x2="100" y2="34" />
          </svg>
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

/** Fades sections in as they scroll into view (skipped when the user prefers reduced motion). */
function useReveal() {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const items = root.current?.querySelectorAll('.reveal') ?? [];
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { items.forEach((el) => el.classList.add('in')); return; }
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
  // Live cameras in rotation, and how many countries they span.
  const cameras = trafficStreams.length || rows.length || catalog.data?.length || 0;
  const countries = new Set(trafficStreams.map((s) => s.country)).size || new Set((catalog.data ?? []).map((c) => c.country).filter((c) => c && c !== 'XX')).size;
  const steps = [1, 2, 3, 4] as const;
  const ways = [[1, '/live'], [2, '/blink'], [3, '/stats'], [4, '/agents']] as const;
  const players = usePlayers();
  return (
    <div className="landing" ref={revealRoot}>
      <section className="hero">
        <div className="hero-head">
          <h1>{t('landing.title')}</h1>
          <div className="hero-side">
            <p className="lead">{t('landing.lead')}</p>
            <div className="hero-cta">
              <Link className="btn primary-btn" to="/live">{t('landing.ctaLive')}</Link>
              <Link className="btn ghost-btn" to="/how">{t('landing.ctaHow')}</Link>
            </div>
          </div>
        </div>
        <LiveStage />
        <dl className="hero-facts">
          <div><dt>{t('landing.stat.cameras')}</dt><dd>{cameras}</dd></div>
          <div><dt>{t('landing.stat.countries')}</dt><dd>{countries}</dd></div>
          <div><dt>{t('landing.stat.round')}</dt><dd>{t('landing.stat.roundValue')}</dd></div>
          <div><dt>{t('landing.stat.fee')}</dt><dd>2%</dd></div>
          {players?.wallets ? (
            <div><dt>{t('landing.stat.players')}</dt><dd><Link to="/stats">{players.wallets}</Link></dd></div>
          ) : null}
        </dl>
      </section>

      <section className="band reveal">
        <h2 className="section-title">{t('landing.steps.title')}</h2>
        <ol className="track">
          {steps.map((n) => (
            <li key={n}>
              <h3>{t(`landing.step${n}.title`)}</h3>
              <p>{t(`landing.step${n}.text`)}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="band reveal">
        <div className="band-head">
          <h2 className="section-title">{t('landing.ways.title')}</h2>
          <p>{t('landing.ways.lead')}</p>
        </div>
        <ul className="ways">
          {ways.map(([n, path]) => (
            <li key={path}>
              <Link to={path}>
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
              <div key={n}><dt>{t(`landing.why${n}.title`)}</dt><dd>{t(`landing.why${n}.text`)}</dd></div>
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
