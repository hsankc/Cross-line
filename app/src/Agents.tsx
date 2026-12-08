import type { FormEvent } from 'react';
import { isAddress, type Address, type Instruction } from '@solana/kit';
import { useConnectedWallet } from '@solana/kit-plugin-wallet/react';
import {
  bytesToHex, CROSSLINE_PROGRAM_ADDRESS, fetchMaybeAllowance, findAllowancePda, getAllowanceDiscriminatorBytes,
  getRevokeAllowanceInstructionAsync, getSetAllowanceInstructionAsync,
} from '../../client/src/index';
import { getChainTime, useAllowances } from './chain';
import { explorerLink, preview } from './config';
import { usePrefs, useT } from './prefs';
import { formatSol, parseSol, useClock } from './round';
import { InlineError, LocalizedError, TransactionStatus, useTransaction } from './Wallet';
import { walletClient } from './wallet-client';
import './pages.css';

const SECONDS_PER_DAY = 86_400;
const example = 'npx tsx agent/agent.ts --owner <your address>';
const exampleUrl = 'https://github.com/hsankc/Cross-line/tree/main/agent';
/** The example agent we run on devnet, and the wallet that gave it its budget. */
const EXAMPLE_OWNER = '8NUSHqAzgzxDY7gJf6N6pxtdvxLAZn7BE3HLGwTJ16qy' as Address;
const EXAMPLE_AGENT = '2Y8oVcoB5Bonkh1XMr8e8KSZkEAgqxhCJgV9k5jwfuLC' as Address;

/** The running example agent, read from its on-chain allowance, so the page shows an agent at work without a wallet. */
function ExampleAgent() {
  const t = useT();
  const { lang } = usePrefs();
  const { data, error } = useAllowances(EXAMPLE_OWNER);
  const example = data?.find(({ allowance }) => allowance.agent === EXAMPLE_AGENT);
  const betsFormat = new Intl.NumberFormat(lang);
  return (
    <section className="panel agents-card agents-live" aria-labelledby="agents-live">
      <div className="agents-card-heading">
        <h2 id="agents-live"><span className="agents-live-dot" aria-hidden="true" />{t('agents.liveTitle')}</h2>
        <a className="text-link" href={explorerLink('address', EXAMPLE_AGENT)} title={EXAMPLE_AGENT}
          aria-label={t('agents.explorer', { agent: EXAMPLE_AGENT })} target="_blank" rel="noreferrer">
          {EXAMPLE_AGENT.slice(0, 4)}…{EXAMPLE_AGENT.slice(-4)}
        </a>
      </div>
      <p className="agents-live-text">{t('agents.liveText')}</p>
      {example ? (
        <dl className="agents-facts">
          <div className="agents-budget"><dt>{t('agents.budgetLeft')}</dt><dd>{formatSol(example.budgetLeft, 4)} SOL</dd></div>
          <div><dt>{t('agents.cap')}</dt><dd>{formatSol(example.allowance.perBetCap, 4)} SOL</dd></div>
          <div><dt>{t('agents.spent')}</dt><dd>{formatSol(example.allowance.spent, 4)} SOL</dd></div>
          <div><dt>{t('agents.bets')}</dt><dd>{betsFormat.format(example.allowance.bets)}</dd></div>
        </dl>
      ) : <p className="muted small" role="status">{error || data ? t('agents.liveMissing') : t('agents.loading')}</p>}
      <a className="text-link" href={exampleUrl} target="_blank" rel="noreferrer">{t('agents.liveCode')}</a>
    </section>
  );
}

function AgentBudgets({ owner, canSign }: { owner?: Address; canSign: boolean }) {
  const t = useT();
  const { lang } = usePrefs();
  const { data, error, mutate } = useAllowances(owner);
  const tx = useTransaction();
  const now = useClock();
  const dateFormat = new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeStyle: 'short' });
  const betsFormat = new Intl.NumberFormat(lang);
  const disabled = !canSign || tx.pending;

  async function submit(build: () => Promise<Instruction>) {
    if (!owner || !canSign || tx.pending) return;
    function assertOwner() {
      if (walletClient.wallet.getState().connected?.account.address !== owner) {
        throw new LocalizedError('agents.walletChanged');
      }
    }
    const signature = await tx.submit(async () => {
      assertOwner();
      const ix = await build();
      assertOwner();
      const sent = await walletClient.sendTransaction([ix]);
      return sent.context.signature;
    });
    if (signature) void mutate().catch(() => undefined);
  }

  function grant(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!owner || disabled) return;
    const form = new FormData(event.currentTarget);
    const agent = String(form.get('agent') ?? '').trim();
    const perBetCap = parseSol(String(form.get('cap') ?? '').trim().replace(',', '.'));
    const deposit = parseSol(String(form.get('deposit') ?? '').trim().replace(',', '.'), 0n);
    const days = Number(form.get('days'));

    void submit(async () => {
      if (!isAddress(agent)) throw new LocalizedError('agents.invalidAddress');
      if (agent === owner) throw new LocalizedError('agents.sameAddress');
      if (perBetCap === undefined) throw new LocalizedError('agents.invalidCap');
      if (deposit === undefined) throw new LocalizedError('agents.invalidDeposit');
      if (!Number.isInteger(days) || days < 1 || days > 30) throw new LocalizedError('agents.invalidDays');

      if (deposit === 0n) {
        const [pda] = await findAllowancePda({ owner, agent });
        const account = await fetchMaybeAllowance(walletClient.rpc, pda, { commitment: 'confirmed' });
        if (!account.exists || account.programAddress !== CROSSLINE_PROGRAM_ADDRESS
          || bytesToHex(account.data.discriminator) !== bytesToHex(getAllowanceDiscriminatorBytes())
          || account.data.owner !== owner || account.data.agent !== agent) {
          throw new LocalizedError('agents.depositRequired');
        }
      }

      const expiresAt = await getChainTime() + BigInt(days * SECONDS_PER_DAY);
      return getSetAllowanceInstructionAsync({ owner: walletClient.identity, agent, perBetCap, expiresAt, deposit });
    });
  }

  function revoke(agent: Address) {
    void submit(() => getRevokeAllowanceInstructionAsync({ owner: walletClient.identity, agent }));
  }

  return (
    <div className="agents-grid">
      <section className="panel agents-grant" aria-labelledby="agents-grant">
        <h2 id="agents-grant">{t('agents.grantTitle')}</h2>
        {!owner && !preview ? <p className="muted">{t('agents.connect')}</p> : (
          <form onSubmit={grant} noValidate>
            <fieldset disabled={disabled} aria-labelledby="agents-grant" aria-describedby="agents-update">
              <div className="form-field">
                <label htmlFor="agent-address">{t('agents.address')}</label>
                <input id="agent-address" name="agent" required spellCheck={false} autoComplete="off" autoCapitalize="none" />
              </div>
              <div className="agents-amounts">
                <div className="form-field">
                  <label htmlFor="agent-cap">{t('agents.capInput')}</label>
                  <input id="agent-cap" name="cap" inputMode="decimal" defaultValue="0.02" required />
                </div>
                <div className="form-field">
                  <label htmlFor="agent-deposit">{t('agents.deposit')}</label>
                  <input id="agent-deposit" name="deposit" inputMode="decimal" defaultValue="0.2" required />
                </div>
              </div>
              <div className="form-field">
                <label htmlFor="agent-days">{t('agents.days')}</label>
                <input id="agent-days" name="days" type="number" min={1} max={30} defaultValue={7} required />
              </div>
              <p className="muted small" id="agents-update">{t('agents.update')}</p>
              <button className="primary" type="submit" disabled={disabled}>{t('agents.grant')}</button>
            </fieldset>
          </form>
        )}
        {owner && !preview && !canSign && <p className="notice">{t('wallet.version')}</p>}
      </section>

      {!owner && !preview && <ExampleAgent />}
      {(owner || preview) && (
        <section className="agents-list" aria-labelledby="agents-list">
          <h2 id="agents-list">{t('agents.yours')}</h2>
          <div className="agents-feedback" aria-live="polite">
            {tx.pending && <p className="muted">{t('slip.confirm')}</p>}
            <TransactionStatus {...tx} />
          </div>
          <InlineError error={error} fallback="wallet.rpcError" />
          {data?.length ? (
            <ul className="rows">
              {data.map(({ allowance, budgetLeft }) => {
                const { agent, perBetCap, spent, bets, expiresAt } = allowance;
                const expires = new Date(Number(expiresAt) * 1000);
                return (
                  <li className="panel agents-card" key={agent}>
                    <div className="agents-card-heading">
                      <a className="text-link" href={explorerLink('address', agent)} title={agent}
                        aria-label={t('agents.explorer', { agent })} target="_blank" rel="noreferrer">
                        {agent.slice(0, 4)}…{agent.slice(-4)}
                      </a>
                      {now >= Number(expiresAt) && <span className="phase agents-expired">{t('agents.expired')}</span>}
                    </div>
                    <dl className="agents-facts">
                      <div className="agents-budget"><dt>{t('agents.budgetLeft')}</dt><dd>{formatSol(budgetLeft, 9)} SOL</dd></div>
                      <div><dt>{t('agents.cap')}</dt><dd>{formatSol(perBetCap, 9)} SOL</dd></div>
                      <div><dt>{t('agents.spent')}</dt><dd>{formatSol(spent, 9)} SOL</dd></div>
                      <div><dt>{t('agents.bets')}</dt><dd>{betsFormat.format(bets)}</dd></div>
                      <div className="agents-expiry"><dt>{t('agents.expires')}</dt>
                        <dd><time dateTime={expires.toISOString()}>{dateFormat.format(expires)}</time></dd></div>
                    </dl>
                    <button className="secondary" type="button" disabled={disabled} onClick={() => revoke(agent)}>
                      {t('agents.revoke')}
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : data ? <p className="panel empty">{t('agents.empty')}</p>
            : !error && <p className="panel empty" role="status">{t('agents.loading')}</p>}
        </section>
      )}
    </div>
  );
}

export function Agents() {
  const t = useT();
  const connected = useConnectedWallet(walletClient);
  const address = connected?.account.address;
  const owner = address && isAddress(address) ? address : undefined;
  const canSign = !preview && Boolean(connected?.supportedTransactionVersions.has(0));

  return (
    <>
      <header className="page-heading agents-heading">
        <span className="demo">{t('demo.badge')}</span>
        <h1>{t('nav.agents')}</h1>
        <ul className="agents-rules">
          <li>{t('agents.keys')}</li>
          <li>{t('agents.limits')}</li>
          <li>{t('agents.ownership')}</li>
          <li>{t('agents.refund')}</li>
        </ul>
        <a className="text-link agents-example" href={exampleUrl} target="_blank" rel="noreferrer">
          <span>{t('agents.example')}</span>
          <code>{example}</code>
        </a>
      </header>
      <AgentBudgets key={owner ?? 'disconnected'} owner={owner} canSign={canSign} />
      {owner && <div className="agents-below"><ExampleAgent /></div>}
    </>
  );
}
