import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter, Link, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { ClientProvider } from '@solana/react';
import '@fontsource-variable/inter';
import { Agents } from './Agents';
import { FaucetButton } from './Faucet';
import { BlinkLink } from './BlinkLink';
import { Bets } from './Bets';
import { Cameras } from './Cameras';
import { Host } from './Host';
import { cluster, explorerLink, preview, programAddress } from './config';
import type { MessageKey } from './i18n';
import { Intro, Landing } from './Landing';
import { Leaderboard } from './Leaderboard';
import { Live } from './Live';
import { LiveGame } from './LiveGame';
import { DemoReplay } from './DemoReplay';
import { Wordmark } from './Logo';
import { PrefControls, PrefsProvider, useT } from './prefs';
import { Proof, Rounds } from './Rounds';
import { Stats } from './Stats';
import { walletClient } from './wallet-client';
import { Wallet } from './Wallet';
import { HowTech } from './HowTech';
import './styles.css';

// The Lines page (laying counting lines by hand) exists only on the local dev server.
const Lines = import.meta.env.DEV ? lazy(() => import('./Lines').then((m) => ({ default: m.Lines }))) : () => null;

const steps = [1, 2, 3, 4, 5] as const;

function How() {
  const t = useT();
  return (
    <>
      <header className="page-heading"><h1>{t('how.title')}</h1></header>
      <div className="proof-grid">
        <ol className="steps panel">{steps.map(n => <li key={n}><h2>{t(`how.step${n}.title`)}</h2><p>{t(`how.step${n}.text`)}</p></li>)}</ol>
        <section className="panel trust">
          <h2>{t('how.trust')}</h2>
          <p>{t('how.oracle')}</p>
          <p>{t('how.admin')}</p>
          <p>{t('how.fairPlay')}</p>
          <p className="muted">{t('how.credits')}</p>
          <Link className="text-link" to="/rounds">{t('how.rounds')}</Link>
        </section>
      </div>
      <HowTech />
    </>
  );
}

type NavItem = [string, MessageKey, MessageKey, string];
/**
 * One header row, like the first Crossline site. Every page shows on wide screens; narrower ones fold the
 * rest into More. Tiers: 'a' always inline, 'c' inline from 1200px, 'b' inline from 1400px.
 * The phone bar shows Live, Cameras, Bets, Leaderboard and More.
 */
const pages: (readonly [...NavItem, 'a' | 'b' | 'c'])[] = [
  ['/live', 'nav.live', 'nav.short.live', 'M3 12h4l3-8 4 16 3-8h4', 'a'],
  ['/cameras', 'nav.cameras', 'nav.short.cameras', 'M3 7h13v10H3zM16 10l5-3v10l-5-3', 'a'],
  ['/bets', 'nav.bets', 'nav.short.bets', 'M4 5h16v14H4zM4 10h16M9 15h6', 'a'],
  ['/leaderboard', 'nav.leaderboard', 'nav.short.leaderboard', 'M7 21h10M12 17v4M6 4h12v5a6 6 0 0 1-12 0zM6 6H3a3 3 0 0 0 3 4M18 6h3a3 3 0 0 1-3 4', 'c'],
  ['/stats', 'nav.data', 'nav.data', 'M4 4v16h16M8 15l4-4 3 2 5-6', 'b'],
  ['/agents', 'nav.agents', 'nav.agents', 'M5 8h14v11H5zM12 5v3M2 12v3M22 12v3M9 12v1M15 12v1M10 16h4', 'b'],
  ['/blink', 'nav.blink', 'nav.blink', 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1', 'b'],
  ['/host', 'nav.host', 'nav.short.host', 'M12 3v18M3 12h18', 'b'],
  ['/how', 'nav.how', 'nav.short.how', 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v6M12 7.5v.5', 'c'],
];
const folded = pages.filter(([, , , , tier]) => tier !== 'a');

const NavIcon = ({ d }: { d: string }) => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d={d} /></svg>
);

/** One header link. Live carries an on-air dot. */
function NavItemLink({ item: [to, long, short, icon, tier] }: { item: typeof pages[number] }) {
  const t = useT();
  const live = to === '/live';
  const phone = to === '/leaderboard' ? ' nav-phone' : '';
  return (
    <NavLink to={to} className={({ isActive }) => `nav-${tier}${phone}${live ? ' nav-live' : ''}${isActive ? ' active' : ''}`}>
      {live && <i className="live-dot" aria-hidden="true" />}
      <NavIcon d={icon} />
      <span className="nav-long">{t(long)}</span><span className="nav-short">{t(short)}</span>
    </NavLink>
  );
}

function NavMore() {
  const t = useT();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);
  const here = folded.some(([to]) => pathname.startsWith(to));
  return (
    <div className="nav-more" ref={root}>
      <button type="button" className={here ? 'active' : undefined} aria-expanded={open} aria-controls="nav-more-menu"
        onClick={() => setOpen((value) => !value)}>
        <NavIcon d="M5 12h.01M12 12h.01M19 12h.01" />
        <span>{t('nav.more')}</span>
      </button>
      {open && (
        <div className="nav-more-menu" id="nav-more-menu">
          {folded.map(([to, long, , icon, tier]) => (
            <NavLink key={to} to={to} className={`m-${tier}${to === '/leaderboard' ? ' m-phone' : ''}`}><NavIcon d={icon} />{t(long)}</NavLink>
          ))}
        </div>
      )}
    </div>
  );
}

function Shell() {
  const t = useT();
  return (
    <HashRouter>
      <Intro />
      <header className="site-header">
        <div className="header-inner">
          <Link className="brand" to="/" aria-label="Crossline">
            <Wordmark size={30} />
          </Link>
          <nav className="site-nav" aria-label={t('nav.label')}>
            {pages.map((item) => <NavItemLink key={item[0]} item={item} />)}
            <NavMore />
          </nav>
          <div className="header-tools">
            <PrefControls />
            <FaucetButton />
            <Wallet />
          </div>
        </div>
      </header>
      <main>
        {preview && <div className="preview">{t('preview.banner')}</div>}
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/live" element={<LiveGame />} />
          <Route path="/replays" element={<Live />} />
          <Route path="/demo-replay" element={<DemoReplay />} />
          <Route path="/cameras" element={<Cameras />} />
          <Route path="/host" element={<Host />} />
          <Route path="/agents" element={<Agents />} />
          <Route path="/blink" element={<BlinkLink />} />
          <Route path="/bets" element={<Bets />} />
          <Route path="/leaderboard" element={<Leaderboard />} />
          <Route path="/stats" element={<Stats />} />
          <Route path="/rounds" element={<Rounds />} />
          <Route path="/rounds/:id" element={<Proof />} />
          <Route path="/how" element={<How />} />
          {import.meta.env.DEV && <Route path="/lines" element={<Suspense fallback={null}><Lines /></Suspense>} />}
          <Route path="*" element={<section className="panel empty"><h1>404</h1><Link to="/">{t('nav.home')}</Link></section>} />
        </Routes>
      </main>
      <footer className="site-footer">
        <div className="footer-inner">
          <div className="footer-brand">
            <Wordmark size={22} />
            <p className="muted small">{t('footer.disclaimer')}</p>
          </div>
          <div className="footer-links">
            <a href="https://github.com/hsankc/Cross-line" target="_blank" rel="noreferrer">{t('footer.source')}</a>
            <a href={explorerLink('address', programAddress)} target="_blank" rel="noreferrer">{t('footer.program')}</a>
            <span className="muted">{cluster}</span>
          </div>
        </div>
      </footer>
    </HashRouter>
  );
}

function App() {
  return (
    <PrefsProvider>
      <ClientProvider client={walletClient}>
        <Shell />
      </ClientProvider>
    </PrefsProvider>
  );
}

const container = document.getElementById('root')! as HTMLElement & { __root?: ReturnType<typeof createRoot> };
container.__root ??= createRoot(container);
container.__root.render(<App />);
