import { useState } from 'react';
import useSWR from 'swr';
import type { Address } from '@solana/kit';
import { useConnectedWallet } from '@solana/kit-plugin-wallet/react';
import { explorerLink, preview } from './config';
import { useBlinkBase } from './media';
import { usePrefs, useT } from './prefs';
import { useBalance } from './Wallet';
import { walletClient } from './wallet-client';
import './faucet.css';

/** Below this balance the notice says the wallet needs test SOL to play. */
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
 * Shown under the header for every connected wallet: once a day each wallet can ask the Crossline
 * worker's faucet (POST /api/faucet) for 0.2 test SOL, so a new player or a judge can bet right
 * away. DEMO: devnet test SOL only.
 */
export function FaucetNotice() {
  const t = useT();
  const { lang } = usePrefs();
  const connected = useConnectedWallet(walletClient);
  const owner = connected?.account.address as Address | undefined;
  const balance = useBalance(owner);
  const { base } = useBlinkBase();
  const status = useFaucetStatus(base, owner);
  const [state, setState] = useState<{ busy?: boolean; message?: string; signature?: string; error?: boolean }>({});
  if (preview || !owner || balance.data === undefined) return null;

  const nextAt = status.data ?? undefined;
  const at = (ms: number) => new Date(ms).toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' });
  const low = balance.data < LOW_SOL;

  async function request() {
    if (!base || state.busy) return;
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

  return (
    <div className={low ? 'faucet-notice' : 'faucet-notice quiet'}>
      <p>
        <strong>{low ? t('faucet.need') : t('faucet.daily')}</strong>{' '}
        <span className="muted">{nextAt && !state.signature ? t('faucet.next', { time: at(nextAt) }) : t('faucet.devnet')}</span>
      </p>
      {base ? (
        <button type="button" className={low ? 'primary' : 'ghost-btn btn'} disabled={state.busy || !!state.signature || !!nextAt} onClick={() => void request()}>
          {state.busy ? t('faucet.sending') : state.signature || nextAt ? t('faucet.taken') : t('faucet.get')}
        </button>
      ) : (
        <a className="text-link" href="https://faucet.solana.com" target="_blank" rel="noreferrer">faucet.solana.com</a>
      )}
      <p className={state.error ? 'notice' : 'muted'} role="status">
        {state.message}
        {state.signature && <> <a className="text-link" href={explorerLink('tx', state.signature)} target="_blank" rel="noreferrer">{t('wallet.transaction')}</a></>}
      </p>
    </div>
  );
}
