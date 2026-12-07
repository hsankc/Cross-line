import { useState } from 'react';
import type { Address } from '@solana/kit';
import { useConnectedWallet } from '@solana/kit-plugin-wallet/react';
import { explorerLink, preview } from './config';
import { useBlinkBase } from './media';
import { useT } from './prefs';
import { useBalance } from './Wallet';
import { walletClient } from './wallet-client';
import './faucet.css';

/** Below this balance a connected wallet is offered test SOL. */
const LOW_SOL = 0.05;

/**
 * Shown under the header while the connected wallet has (almost) no devnet SOL: one click asks the
 * Crossline worker's faucet (POST /api/faucet, rate limited) for 0.2 test SOL, so a new player or
 * a judge can bet right away. DEMO: devnet test SOL only.
 */
export function FaucetNotice() {
  const t = useT();
  const connected = useConnectedWallet(walletClient);
  const owner = connected?.account.address as Address | undefined;
  const balance = useBalance(owner);
  const { base } = useBlinkBase();
  const [state, setState] = useState<{ busy?: boolean; message?: string; signature?: string; error?: boolean }>({});
  if (preview || !owner || balance.data === undefined || (balance.data >= LOW_SOL && !state.signature)) return null;

  async function request() {
    if (!base || state.busy) return;
    setState({ busy: true });
    try {
      const response = await fetch(`${base}/api/faucet`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ account: owner }),
      });
      const body = await response.json().catch(() => ({})) as { message?: string; signature?: string };
      setState({ message: body.message ?? `HTTP ${response.status}`, signature: body.signature, error: !response.ok });
      if (response.ok) window.setTimeout(() => void balance.mutate(), 4000);
    } catch {
      setState({ message: t('faucet.offline'), error: true });
    }
  }

  return (
    <div className="faucet-notice">
      <p><strong>{t('faucet.need')}</strong> <span className="muted">{t('faucet.devnet')}</span></p>
      {base ? (
        <button type="button" className="primary" disabled={state.busy || !!state.signature} onClick={() => void request()}>
          {state.busy ? t('faucet.sending') : t('faucet.get')}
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
