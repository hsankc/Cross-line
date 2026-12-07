import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import useSWR from 'swr';
import {
  getBase58Decoder, getBase64EncodedWireTransaction, getBase64Encoder, getTransactionDecoder,
  isTransactionModifyingSigner, isTransactionSendingSigner, type Transaction,
} from '@solana/kit';
import { useConnectedWallet } from '@solana/kit-plugin-wallet/react';
import { useBlinkBase } from './media';
import { useT } from './prefs';
import { TransactionStatus, useTransaction } from './Wallet';
import { walletClient } from './wallet-client';
import './pages.css';

/** The parts of a Solana Action GET response this page renders. */
interface ActionParameter {
  name: string;
  label?: string;
  type?: string;
  required?: boolean;
  min?: number;
  max?: number;
  options?: { label: string; value: string }[];
}
interface ActionLink { label: string; href: string; parameters?: ActionParameter[] }
interface ActionCard {
  icon: string;
  title: string;
  description: string;
  label: string;
  disabled?: boolean;
  links?: { actions: ActionLink[] };
}

/** Signs a transaction built by the Action server with the connected wallet and sends it. */
async function signAndSend(transaction: Transaction): Promise<string> {
  const signer = walletClient.identity;
  if (isTransactionModifyingSigner(signer)) {
    const [signed] = await signer.modifyAndSignTransactions([transaction as never]);
    return walletClient.rpc.sendTransaction(getBase64EncodedWireTransaction(signed as Transaction),
      { encoding: 'base64', preflightCommitment: 'confirmed' }).send();
  }
  if (isTransactionSendingSigner(signer)) {
    const [signature] = await signer.signAndSendTransactions([transaction as never]);
    return getBase58Decoder().decode(signature);
  }
  throw new Error('This wallet cannot sign transactions.');
}

/**
 * Stable link to the live Blink (/#/blink). Public Blink viewers such as dial.to may be offline,
 * so the page renders the Solana Action itself: it GETs the card from the worker's current
 * address, POSTs the wallet address for the button pressed, and has the wallet sign the
 * returned transaction. That is the same exchange a Blink client performs.
 */
export function BlinkLink() {
  const t = useT();
  const { base, isLoading } = useBlinkBase();
  const endpoint = base ? `${base}/api/actions/bet` : undefined;
  const card = useSWR(endpoint, async (url: string) => {
    const response = await fetch(url, { cache: 'no-store' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json() as Promise<ActionCard>;
  }, { refreshInterval: 5000 });
  const connected = useConnectedWallet(walletClient);
  const owner = connected?.account.address;
  const tx = useTransaction();
  const [message, setMessage] = useState<string>();

  async function run(href: string) {
    if (!endpoint || !owner) return;
    setMessage(undefined);
    await tx.submit(async () => {
      const response = await fetch(new URL(href, endpoint), {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ account: owner }),
      });
      const body = await response.json().catch(() => ({})) as { transaction?: string; message?: string };
      if (!response.ok || !body.transaction) throw new Error(body.message ?? `HTTP ${response.status}`);
      setMessage(body.message);
      const transaction = getTransactionDecoder().decode(getBase64Encoder().encode(body.transaction)) as Transaction;
      return signAndSend(transaction);
    });
    void card.mutate();
  }

  if (!endpoint || (!card.data && !card.error)) {
    return (
      <section className="panel empty">
        <h1>{t('blink.title')}</h1>
        <p className="muted">{endpoint || isLoading ? t('blink.opening') : t('blink.offline')}</p>
        {!endpoint && !isLoading && <Link className="text-link" to="/live">{t('blink.playHere')}</Link>}
      </section>
    );
  }

  const action = card.data;
  const buttons = action?.links?.actions.filter((a) => !a.parameters?.length) ?? [];
  const form = action?.links?.actions.find((a) => a.parameters?.length);
  const busy = tx.pending || !owner;

  function submitForm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!form) return;
    const values = new FormData(event.currentTarget);
    const href = form.href.replace(/\{(\w+)\}/g, (_, name: string) =>
      encodeURIComponent(String(values.get(name) ?? '').trim().replace(',', '.')));
    void run(href);
  }

  return (
    <div className="blink-page">
      <article className="panel blink-card" aria-labelledby="blink-card-title">
        {action && <img src={action.icon} alt="" width={720} height={720} />}
        <div className="blink-body">
          <p className="blink-source">{new URL(endpoint).host} · Solana Action · devnet</p>
          {card.error && !action && <p className="notice">{t('blink.cardError')}</p>}
          {action && (
            <>
              <h1 id="blink-card-title">{action.title}</h1>
              <p className="blink-description">{action.description}</p>
              {action.disabled ? (
                <button type="button" className="secondary" disabled>{action.label}</button>
              ) : (
                <>
                  <div className="blink-buttons">
                    {buttons.map((a) => (
                      <button key={a.href} type="button" className="secondary" disabled={busy} onClick={() => void run(a.href)}>
                        {a.label}
                      </button>
                    ))}
                  </div>
                  {form && (
                    <form className="blink-form" onSubmit={submitForm}>
                      <fieldset disabled={busy}>
                        {form.parameters!.map((p) => p.options ? (
                          <div key={p.name} className="blink-options" role="radiogroup" aria-label={p.label ?? p.name}>
                            {p.options.map((o, i) => (
                              <label key={o.value}>
                                <input type="radio" name={p.name} value={o.value} defaultChecked={i === 0} required={p.required} />
                                {o.label}
                              </label>
                            ))}
                          </div>
                        ) : (
                          <div key={p.name} className="form-field">
                            <label htmlFor={`blink-${p.name}`}>{p.label ?? p.name}</label>
                            <input id={`blink-${p.name}`} name={p.name} inputMode="decimal" defaultValue="0.02"
                              required={p.required} autoComplete="off" />
                          </div>
                        ))}
                        <button className="primary" type="submit">{form.label}</button>
                      </fieldset>
                    </form>
                  )}
                </>
              )}
              {!owner && <p className="muted">{t('blink.connect')}</p>}
              <div aria-live="polite">
                {tx.pending && <p className="muted">{t('slip.confirm')}</p>}
                {message && (tx.pending || tx.signature) && <p>{message}</p>}
                <TransactionStatus {...tx} />
              </div>
            </>
          )}
        </div>
      </article>
      <p className="muted small">{t('blink.about')}</p>
      <p className="blink-url">
        <span className="muted small">{t('blink.actionUrl')}</span>
        <code>solana-action:{endpoint}</code>
      </p>
    </div>
  );
}
