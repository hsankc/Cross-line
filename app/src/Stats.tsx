import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import useSWR from 'swr';
import { preview } from './config';
import type { MessageKey } from './i18n';
import { mockMarketHistory } from './mock';
import { fetchHistory, historyUrl, usePlayers } from './players';
import { usePrefs, useT } from './prefs';
import {
  MARKET_SIDES, calibrationBins, latestRounds, poolTotal,
  summarizeCameras, summarizeHistory, winningProbability, type MarketHistory, type MarketSide,
} from './statsData';

/** Rounds of the first version (previous program), read back from devnet by oracle/src/import-dev3pack.ts. */
const archiveUrl = `${import.meta.env.BASE_URL}data/archive-rounds.json`;
type Source = 'live' | 'archive';
const demoHistory = mockMarketHistory();
const sideKeys = { under: 'side.Under', range: 'side.Range', over: 'side.Over' } as const;
const ticks = [0, 0.25, 0.5, 0.75, 1];
const x = (value: number) => 78 + value * 342;
const y = (value: number) => 192 - value * 168;

/** Outside wallets that bet on this program; hidden until there is at least one. */
function Players() {
  const t = useT();
  const { lang } = usePrefs();
  const players = usePlayers();
  if (!players?.wallets || players.since === null) return null;
  const since = new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'short' }).format(players.since * 1000);
  return (
    <p className="panel stats-players">
      <strong>{t('players.count', { wallets: players.wallets, bets: players.bets })}</strong>
      <span className="muted small">{t('players.note', { since })}</span>
    </p>
  );
}

function Calibration({ bins, percent }: {
  bins: ReturnType<typeof calibrationBins>;
  percent: (value: number) => string;
}) {
  const t = useT();
  const maxSamples = Math.max(1, ...bins.map(bin => bin.samples));
  return (
    <figure className="stats-calibration">
      <svg viewBox="0 0 448 248" role="img" aria-labelledby="calibration-title calibration-details">
        <title id="calibration-title">{t('market.calibration')}</title>
        <desc id="calibration-details">{bins.map(bin => t('market.point', {
          p: percent(bin.probability), rate: percent(bin.winRate), n: bin.samples,
        })).join(' ') || t('market.sparse')}</desc>
        {ticks.map(tick => (
          <g key={tick} className="stats-gridline">
            <path d={`M${x(0)} ${y(tick)} H${x(1)} M${x(tick)} ${y(0)} V${y(1)}`} />
            <text x={x(0) - 10} y={y(tick)} textAnchor="end" dominantBaseline="middle">{percent(tick)}</text>
            <text x={x(tick)} y={y(0) + 20} textAnchor="middle">{percent(tick)}</text>
          </g>
        ))}
        <path className="stats-diagonal" d={`M${x(0)} ${y(0)} L${x(1)} ${y(1)}`} />
        {bins.map(bin => (
          <circle key={bin.probability} className="stats-dot" cx={x(bin.probability)} cy={y(bin.winRate)}
            r={Math.sqrt(16 + 84 * bin.samples / maxSamples)}>
            <title>{t('market.point', { p: percent(bin.probability), rate: percent(bin.winRate), n: bin.samples })}</title>
          </circle>
        ))}
        <text className="stats-axis" x={x(0.5)} y="238" textAnchor="middle">{t('market.implied')}</text>
        <text className="stats-axis" transform={`translate(18 ${y(0.5)}) rotate(-90)`} textAnchor="middle">{t('market.actual')}</text>
      </svg>
      <figcaption className="muted small">{t('market.caption')}</figcaption>
      {!bins.length && <p className="muted small">{t('market.sparse')}</p>}
    </figure>
  );
}

const cameraColumns = [
  'market.camera', 'market.rounds', 'market.mean', 'market.span',
  'side.Under', 'side.Range', 'side.Over', 'market.voids',
] as const;
const roundColumns = [
  'market.round', 'market.camera', 'market.range', 'market.count',
  'market.winner', 'market.pool', 'market.winProbability',
] as const;

function TableHead({ columns }: { columns: readonly MessageKey[] }) {
  const t = useT();
  return <thead><tr>{columns.map(column => <th scope="col" key={column}>{t(column)}</th>)}</tr></thead>;
}

function MarketReport({ rounds, archive = false }: Pick<MarketHistory, 'rounds'> & { archive?: boolean }) {
  const t = useT();
  const { lang } = usePrefs();
  const summary = summarizeHistory(rounds);
  const cameras = summarizeCameras(rounds);
  const whole = new Intl.NumberFormat(lang);
  const decimal = new Intl.NumberFormat(lang, { maximumFractionDigits: 1 });
  const sol = new Intl.NumberFormat(lang, { maximumFractionDigits: 3 });
  const percentage = new Intl.NumberFormat(lang, { style: 'percent', maximumFractionDigits: 1 });
  const formatSol = (lamports: number) => `${sol.format(lamports / 1e9)} SOL`;
  const sideLabel = (side: MarketSide) => t(sideKeys[side]);
  const kpis: [MessageKey, string][] = [
    ['market.settled', whole.format(summary.settled)],
    ['market.voidRate', percentage.format(summary.voidRate)],
    ['market.volume', formatSol(summary.volume)],
    ['market.averagePool', formatSol(summary.averagePool)],
    ['market.bets', whole.format(summary.bets)],
  ];
  const dash = '—';

  return (
    <div className="stats-report">
      <dl className="panel stats-kpis">
        {kpis.map(([label, value]) => <div key={label}><dt>{t(label)}</dt><dd>{value}</dd></div>)}
      </dl>

      <section className="panel stats-section">
        <h2>{t('market.calibration')}</h2>
        <Calibration bins={calibrationBins(rounds)} percent={percentage.format} />
      </section>

      <section className="panel stats-section">
        <h2>{t('market.mix')}</h2>
        {summary.settled > 0 ? <>
          <div className="stats-mix-bar" aria-hidden="true">
            {MARKET_SIDES.map(side => (
              <span key={side} className={`stats-color-${side}`} style={{ flexGrow: summary.shares[side] }} />
            ))}
          </div>
          <ul className="stats-legend">
            {MARKET_SIDES.map(side => (
              <li key={side}><i className={`stats-color-${side}`} aria-hidden="true" />
                {sideLabel(side)} <strong>{percentage.format(summary.shares[side])}</strong>
              </li>
            ))}
          </ul>
        </> : <p className="muted small">{t('market.noSettled')}</p>}
      </section>

      <section className="panel stats-section">
        <h2 id="stats-cameras">{t('market.cameras')}</h2>
        <div className="stats-scroll" role="region" aria-labelledby="stats-cameras" tabIndex={0}>
          <table>
            <TableHead columns={cameraColumns} />
            <tbody>
              {cameras.map(camera => (
                <tr key={camera.cam}>
                  <th scope="row">{camera.cam}</th>
                  <td>{whole.format(camera.rounds)}</td>
                  <td>{camera.mean === null ? dash : decimal.format(camera.mean)}</td>
                  <td>{camera.span ? camera.span.join('–') : dash}</td>
                  {MARKET_SIDES.map(side => <td key={side}>{camera.settled ? percentage.format(camera.shares[side]) : dash}</td>)}
                  <td>{whole.format(camera.voids)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="panel stats-section">
        <h2 id="stats-recent">{t('market.recent')}</h2>
        <div className="stats-scroll" role="region" aria-labelledby="stats-recent" tabIndex={0}>
          <table>
            <TableHead columns={roundColumns} />
            <tbody>
              {latestRounds(rounds).map(round => {
                const probability = winningProbability(round);
                return (
                  <tr key={round.id}>
                    <th scope="row">{archive ? `#${round.id}` : <Link className="text-link" to={`/rounds/${round.id}`}>#{round.id}</Link>}</th>
                    <td>{round.cam}</td>
                    <td>{round.lo}–{round.hi}</td>
                    <td>{round.count === null ? dash : whole.format(round.count)}</td>
                    <td>{round.win === null
                      ? <span className="muted">{t('market.refunded')}</span>
                      : <span className="stats-winner"><i className={`stats-color-${round.win}`} aria-hidden="true" />{sideLabel(round.win)}</span>}
                    </td>
                    <td>{formatSol(poolTotal(round))}</td>
                    <td>{probability === null ? dash : percentage.format(probability)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

/** Findings from the first-version archive; the numbers come from the data, the model figures from agent/backtest.ts. */
function Findings({ rounds }: Pick<MarketHistory, 'rounds'>) {
  const t = useT();
  const { lang } = usePrefs();
  const percentage = new Intl.NumberFormat(lang, { style: 'percent', maximumFractionDigits: 0 });
  const counts = rounds.flatMap(round => (round.count === null ? [] : [round.count])).sort((a, b) => a - b);
  const summary = summarizeHistory(rounds);
  if (!counts.length) return null;
  const median = counts[Math.floor(counts.length / 2)];
  const zeros = counts.filter(count => count === 0).length / counts.length;
  return (
    <section className="panel stats-section stats-findings">
      <h2>{t('market.findings')}</h2>
      <p>{t('market.finding1', { under: percentage.format(summary.shares.under), median, zeros: percentage.format(zeros) })}</p>
      <p>{t('market.finding2', { roi: '+77%', bets: 447 })}</p>
      <p className="muted small">{t('market.finding3')}</p>
      <p className="muted small"><code>{t('market.backtest')}</code></p>
    </section>
  );
}

export function Stats() {
  const t = useT();
  const [params] = useSearchParams();
  const mock = preview || params.get('mock') === '1';
  const live = useSWR(mock ? null : historyUrl, fetchHistory);
  const archive = useSWR(mock ? null : archiveUrl, fetchHistory);
  const [picked, setPicked] = useState<Source>();
  // Open on the archive (live cameras) until this program has enough rounds from live cameras too.
  const liveCameraRounds = live.data?.rounds.filter(round => !round.replay).length ?? 0;
  const source: Source = picked ?? (liveCameraRounds >= 20 || mock ? 'live' : 'archive');
  const { data, error, isLoading } = source === 'live' ? live : archive;
  const history = mock && source === 'live' ? demoHistory : data;
  const url = source === 'live' ? historyUrl : archiveUrl;

  return (
    <div className="stats-page">
      <header className="page-heading stats-heading">
        <div>
          <p className="stats-demo">{t('demo.badge')}</p>
          <h1>{t('market.title')}</h1>
          <p className="muted">{t('market.intro')}</p>
        </div>
        <a className="text-link stats-download" href={url} target="_blank" rel="noreferrer">{t('market.download')}</a>
      </header>
      {!mock && <Players />}
      <div className="stats-source" role="group" aria-label={t('market.source')}>
        {(['live', 'archive'] as const).map(option => (
          <button key={option} type="button" aria-pressed={source === option} className={source === option ? 'on' : ''}
            onClick={() => setPicked(option)}>
            {t(option === 'live' ? 'market.sourceLive' : 'market.sourceArchive')}
          </button>
        ))}
      </div>
      {source === 'archive' && <p className="muted small stats-preview">{t('market.archiveNote')}</p>}
      {mock && source === 'live' && <p className="muted small stats-preview">{t('market.preview')}</p>}
      {source === 'live' && history?.rounds.some(round => round.replay) && <p className="muted small stats-preview">{t('market.replayNote')}</p>}
      {source === 'archive' && history?.rounds.length ? <Findings rounds={history.rounds} /> : null}
      {history?.rounds.length ? <MarketReport rounds={history.rounds} archive={source === 'archive'} /> : (
        <p className="panel empty muted" role={error ? 'alert' : 'status'}>
          {error ? t('market.error') : isLoading ? t('market.loading') : t('market.empty')}
        </p>
      )}
    </div>
  );
}
