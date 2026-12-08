import { useEffect, useRef, useState } from 'react';
import useSWR from 'swr';
import type { Address } from '@solana/kit';
import { useConnectedWallet } from '@solana/kit-plugin-wallet/react';
import { explorerLink, preview } from './config';
import { useBlinkBase } from './media';
import { usePrefs, useT } from './prefs';
import { useBalance } from './Wallet';
import { walletClient } from './wallet-client';
import './faucet.css';

/** Below this balance the wallet needs test SOL to play: the header drop pulses. */
const LOW_SOL = 0.05;

/** When the worker lets this wallet take test SOL again (ms since epoch), or null if it can now. */
function useFaucetStatus(base: string | undefined, owner: Address | undefined) {
  return useSWR(!preview && base && owner ? ['faucet', base, owner] as const : null, async ([, url, account]) => {
    const response = await fetch(`${url}/api/faucet?account=${account}`, { cache: 'no-store' });
    if (!response.ok) throw new Error(`Faucet HTTP ${response.status}`);
    const body = await response.json() as { nextAt?: number | null };
    return typeof body.nextAt === 'number' ? body.nextAt : null;
  }, { revalidateOnFocus: false });
}

/**
 * Once a day each connected wallet can ask the Crossline worker's faucet (POST /api/faucet)
 * for 0.2 test SOL, so a new player or a judge can bet right away. DEMO: devnet test SOL only.
 */
function useFaucet() {
  const t = useT();
  const { lang } = usePrefs();
  const connected = useConnectedWallet(walletClient);
  const owner = connected?.account.address as Address | undefined;
  const balance = useBalance(owner);
  const { base } = useBlinkBase();
  const status = useFaucetStatus(base, owner);
  const [state, setState] = useState<{ busy?: boolean; message?: string; signature?: string; error?: boolean }>({});
  const nextAt = status.data ?? undefined;

  async function request() {
    if (!base || !owner || state.busy) return;
    setState({ busy: true });
    try {
      const response = await fetch(`${base}/api/faucet`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ account: owner }),
      });
      const body = await response.json().catch(() => ({})) as { message?: string; signature?: string; nextAt?: number };
      if (response.ok) {
        setState({ message: t('faucet.sent'), signature: body.signature });
        window.setTimeout(() => void balance.mutate(), 4000);
      } else {
        setState({ message: body.nextAt ? undefined : body.message ?? `HTTP ${response.status}`, error: !body.nextAt });
      }
      if (body.nextAt) void status.mutate(body.nextAt, { revalidate: false });
    } catch {
      setState({ message: t('faucet.offline'), error: true });
    }
  }

  return {
    ready: !preview && !!owner && balance.data !== undefined,
    connected: !!owner,
    base,
    low: balance.data !== undefined && balance.data < LOW_SOL,
    taken: !!state.signature || !!nextAt,
    next: nextAt && !state.signature ? t('faucet.next', { time: new Date(nextAt).toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' }) }) : undefined,
    state,
    request,
  };
}

type Faucet = ReturnType<typeof useFaucet>;

const Drop = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 3c3.2 4 6 7.2 6 10.6A6 6 0 0 1 6 13.6C6 10.2 8.8 7 12 3z" /><path d="M9.2 14.4a2.9 2.9 0 0 0 2.6 2.6" strokeLinecap="round" />
  </svg>
);

/** The claim button and what happened. */
function FaucetAction({ faucet }: { faucet: Faucet }) {
  const t = useT();
  const { state } = faucet;
  return (
    <>
      {faucet.base ? (
        <button type="button" className="btn primary-btn faucet-get" disabled={state.busy || faucet.taken} onClick={() => void faucet.request()}>
          {state.busy ? t('faucet.sending') : faucet.taken ? t('faucet.taken') : t('faucet.get')}
        </button>
      ) : (
        <a className="text-link" href="https://faucet.solana.com" target="_blank" rel="noreferrer">faucet.solana.com</a>
      )}
      {(state.message || state.signature) && (
        <p className={state.error ? 'faucet-msg error' : 'faucet-msg'} role="status">
          {state.message}
          {state.signature && <> <a className="text-link" href={explorerLink('tx', state.signature)} target="_blank" rel="noreferrer">{t('wallet.transaction')}</a></>}
        </p>
      )}
    </>
  );
}

/** A small drop next to the wallet: opens the daily test SOL claim. Glows while today's claim is still there. */
export function FaucetButton() {
  const t = useT();
  const faucet = useFaucet();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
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
  if (!faucet.ready) return null;
  const glow = !faucet.taken ? (faucet.low ? ' ready low' : ' ready') : '';
  return (
    <div className="faucet-pop" ref={root}>
      <button type="button" className={`icon-btn faucet-btn${glow}`} aria-expanded={open} aria-controls="faucet-menu"
        aria-label={t('faucet.title')} title={t('faucet.title')} onClick={() => setOpen((value) => !value)}>
        <Drop />
      </button>
      {open && (
        <div className="faucet-menu" id="faucet-menu" role="dialog" aria-label={t('faucet.title')}>
          <strong>{faucet.low ? t('faucet.need') : t('faucet.title')}</strong>
          <p className="muted small">{faucet.next ?? t('faucet.devnet')}</p>
          <FaucetAction faucet={faucet} />
        </div>
      )}
    </div>
  );
}

/** The same claim on the landing page, as a compact card under the hero buttons. */
export function FaucetCard() {
  const t = useT();
  const faucet = useFaucet();
  if (preview) return null;
  return (
    <div className={faucet.taken ? 'faucet-card taken' : 'faucet-card'}>
      <span className="faucet-icon"><Drop /></span>
      <div className="faucet-copy">
        <strong>{t('faucet.title')}</strong>
        <span className="muted small">{faucet.connected ? faucet.next ?? t('faucet.devnet') : t('faucet.connect')}</span>
      </div>
      {faucet.ready && <FaucetAction faucet={faucet} />}
    </div>
  );
}
