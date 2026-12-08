// "Report a problem": players report a wrong count, a stream that does not play, a bet or payout problem.
// The report is prefilled with the round, its proof link and the browser, and opens as a GitHub issue
// (public) or is copied to send another way. Nothing is sent without the player's click.
import { useEffect, useRef, useState } from 'react';
import { fill, gameText } from './gameText';
import { usePrefs } from './prefs';
import './report.css';

export type ReportContext = {
  roundId: string;
  camera?: string;
  count?: number;
  outcome?: string;
  /** The connected wallet, added only to bet and payout reports. */
  wallet?: string;
};

const ISSUES = 'https://github.com/hsankc/Cross-line/issues/new';
type Kind = 'count' | 'video' | 'bet' | 'other';
const KINDS: Kind[] = ['count', 'video', 'bet', 'other'];

export function ReportDialog({ context, onClose }: { context: ReportContext; onClose: () => void }) {
  const { lang } = usePrefs();
  const g = gameText[lang];
  const [kind, setKind] = useState<Kind>('count');
  const [note, setNote] = useState('');
  const [copied, setCopied] = useState(false);
  const first = useRef<HTMLButtonElement>(null);
  const label: Record<Kind, string> = { count: g.reportCount, video: g.reportVideo, bet: g.reportBet, other: g.reportOther };
  const withWallet = kind === 'bet' && context.wallet;

  useEffect(() => {
    first.current?.focus();
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    document.addEventListener('keydown', escape);
    return () => document.removeEventListener('keydown', escape);
  }, [onClose]);

  const proof = `${location.origin}${location.pathname}#/rounds/${context.roundId}`;
  const title = `[Report] Round ${context.roundId}: ${gameText.en[`report${kind[0].toUpperCase()}${kind.slice(1)}` as 'reportCount']}`;
  const body = [
    `**Problem:** ${label[kind]}`,
    note.trim() ? `**What I saw:** ${note.trim()}` : undefined,
    '',
    `- Round: ${context.roundId} (${proof})`,
    context.camera ? `- Camera: ${context.camera}` : undefined,
    context.count !== undefined ? `- Count on chain: ${context.count}${context.outcome ? `, ${context.outcome} won` : ''}` : undefined,
    withWallet ? `- Wallet: ${context.wallet}` : undefined,
    `- Page: ${location.href}`,
    `- Browser: ${navigator.userAgent}`,
    `- Time: ${new Date().toISOString()}`,
    '',
    '_Sent from the Report a problem button (DEMO on Solana devnet, test SOL)._',
  ].filter((line) => line !== undefined).join('\n');

  async function copy() {
    try {
      await navigator.clipboard.writeText(`${title}\n\n${body}`);
      setCopied(true);
    } catch { /* clipboard blocked */ }
  }

  return (
    <div className="report-backdrop" onPointerDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="report-card" role="dialog" aria-modal="true" aria-labelledby="report-title">
        <h2 id="report-title">{g.reportTitle}</h2>
        <p className="muted small">{fill(g.reportLead, { id: context.roundId })}</p>
        <div className="report-kinds" role="radiogroup" aria-label={g.reportTitle}>
          {KINDS.map((value, i) => (
            <button key={value} ref={i === 0 ? first : undefined} type="button" role="radio" aria-checked={kind === value}
              className={kind === value ? 'report-kind on' : 'report-kind'} onClick={() => setKind(value)}>
              {label[value]}
            </button>
          ))}
        </div>
        <textarea className="report-note" rows={3} maxLength={600} placeholder={g.reportNote} value={note}
          onChange={(event) => setNote(event.target.value)} />
        {withWallet && <p className="muted small">{g.reportWallet}</p>}
        <div className="report-actions">
          <a className="btn primary-btn" href={`${ISSUES}?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`}
            target="_blank" rel="noreferrer" onClick={() => window.setTimeout(onClose, 300)}>{g.reportOpen}</a>
          <button type="button" className="btn ghost-btn" onClick={() => void copy()}>{copied ? g.reportCopied : g.reportCopy}</button>
          <button type="button" className="btn ghost-btn" onClick={onClose}>{g.close}</button>
        </div>
        <p className="report-fine">{g.reportGithub}</p>
      </div>
    </div>
  );
}
