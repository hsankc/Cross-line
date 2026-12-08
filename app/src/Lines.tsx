// Lines page (local dev server only, #/lines): lay each camera's counting line by hand on its live picture.
// Click once for one end, again for the other, then save; the dev server (vite-lines.ts) writes it into
// collab/streams.json and saves the view it was laid on. Then restart the show so the oracle counts with it.
import { useEffect, useRef, useState } from 'react';
import { trafficStreams, type TrafficStream } from '../../client/src/live-video';
import { cameraPoster } from './media';
import { usePrefs } from './prefs';
import './lines.css';

type Line = [number, number, number, number];
type Point = [number, number];

const TEXT = {
  en: {
    title: 'Counting lines', lead: 'Click one end of the line, then the other, across the lanes. Every vehicle that crosses it is counted.',
    save: 'Save line', saving: 'Saving…', clear: 'Start over', next: 'Next camera', saved: 'Saved', restart: 'Restart the show with these lines',
    restarting: 'Restarting…', restarted: 'Show restarted', current: 'gold dashed: line in use', fresh: 'blue: your new line', loading: 'Connecting to camera…',
    failed: 'This camera does not answer right now.', devOnly: 'Open this page on the local dev server (npm run dev).', keys: 'Enter saves, N goes to the next camera.',
  },
  tr: {
    title: 'Sayım çizgileri', lead: 'Çizginin bir ucuna, sonra diğer ucuna tıkla; şeritlerin karşısına çiz. Çizgiden geçen her araç sayılır.',
    save: 'Çizgiyi kaydet', saving: 'Kaydediliyor…', clear: 'Baştan çiz', next: 'Sonraki kamera', saved: 'Kaydedildi', restart: 'Şovu bu çizgilerle yeniden başlat',
    restarting: 'Yeniden başlatılıyor…', restarted: 'Şov yeniden başladı', current: 'altın kesikli: kullanılan çizgi', fresh: 'mavi: yeni çizgin', loading: 'Kameraya bağlanıyor…',
    failed: 'Bu kamera şu an cevap vermiyor.', devOnly: 'Bu sayfayı yerel geliştirme sunucusunda aç (npm run dev).', keys: 'Enter kaydeder, N sonraki kameraya geçer.',
  },
};

function Player({ stream, onSize, labels }: { stream: TrafficStream; onSize: (ratio: number) => void; labels: { loading: string; failed: string } }) {
  const video = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<'loading' | 'playing' | 'failed'>('loading');
  useEffect(() => {
    const v = video.current!;
    setState('loading');
    let destroy: (() => void) | undefined;
    void import('hls.js').then(({ default: Hls }) => {
      if (!Hls.isSupported()) { v.src = stream.hlsUrl; return; }
      const hls = new Hls({ liveSyncDurationCount: 2 });
      destroy = () => hls.destroy();
      hls.on(Hls.Events.ERROR, (_, error) => { if (error.fatal) setState('failed'); });
      hls.loadSource(stream.hlsUrl);
      hls.attachMedia(v);
      void v.play().catch(() => undefined);
    });
    return () => { destroy?.(); v.removeAttribute('src'); v.load(); };
  }, [stream.hlsUrl]);
  return (
    <>
      <video ref={video} muted playsInline autoPlay poster={cameraPoster(stream.id)}
        onLoadedMetadata={(event) => { const v = event.currentTarget; if (v.videoWidth) onSize(v.videoWidth / v.videoHeight); }}
        onPlaying={() => setState('playing')} />
      {state !== 'playing' && <span className="lines-state">{state === 'failed' ? labels.failed : labels.loading}</span>}
    </>
  );
}

export function Lines() {
  const { lang } = usePrefs();
  const x = TEXT[lang];
  const [streams, setStreams] = useState<TrafficStream[]>(trafficStreams);
  const [dev, setDev] = useState(true);
  const [index, setIndex] = useState(0);
  const [points, setPoints] = useState<Point[]>([]);
  const [hover, setHover] = useState<Point>();
  const [ratio, setRatio] = useState(16 / 9);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<Record<string, boolean>>({});
  const [show, setShow] = useState<'idle' | 'busy' | 'done'>('idle');
  const stage = useRef<HTMLDivElement>(null);
  const stream = streams[index];

  useEffect(() => {
    fetch('/__lines/').then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((data: TrafficStream[]) => setStreams(data)).catch(() => setDev(false));
  }, []);
  useEffect(() => { setPoints([]); setHover(undefined); }, [index]);

  const at = (event: React.PointerEvent): Point => {
    const box = stage.current!.getBoundingClientRect();
    const clamp = (v: number) => Math.min(1, Math.max(0, v));
    return [clamp((event.clientX - box.left) / box.width), clamp((event.clientY - box.top) / box.height)];
  };
  const fresh: Line | undefined = points.length === 2 ? [...points[0], ...points[1]] as Line
    : points.length === 1 && hover ? [...points[0], ...hover] as Line : undefined;

  async function save() {
    if (points.length !== 2 || busy || !stream) return;
    setBusy(true);
    try {
      const response = await fetch('/__lines/', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: stream.id, line: [...points[0], ...points[1]] }),
      });
      const body = await response.json() as { ok?: boolean; zone?: TrafficStream['zone'] };
      if (body.ok && body.zone) {
        setStreams((list) => list.map((s) => (s.id === stream.id ? { ...s, zone: body.zone! } : s)));
        setSaved((map) => ({ ...map, [stream.id]: true }));
        setPoints([]);
      }
    } finally {
      setBusy(false);
    }
  }
  async function restart() {
    setShow('busy');
    const response = await fetch('/__lines/restart', { method: 'POST' }).catch(() => undefined);
    setShow(response?.ok ? 'done' : 'idle');
  }
  const next = () => setIndex((i) => (i + 1) % streams.length);

  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLInputElement) return;
      if (event.key === 'Enter') void save();
      if (event.key.toLowerCase() === 'n') next();
      if (event.key === 'Escape') setPoints([]);
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  });

  if (!stream) return null;
  const current = stream.zone.line;
  return (
    <section className="lines">
      <header className="lines-head">
        <div>
          <h1>{x.title}</h1>
          <p className="muted">{dev ? x.lead : x.devOnly}</p>
        </div>
        <button type="button" className="btn primary-btn" disabled={!dev || show === 'busy'} onClick={() => void restart()}>
          {show === 'busy' ? x.restarting : show === 'done' ? x.restarted : x.restart}
        </button>
      </header>
      <div className="lines-grid">
        <nav className="lines-list" aria-label={x.title}>
          {streams.map((s, i) => (
            <button key={s.id} type="button" className={i === index ? 'lines-cam on' : 'lines-cam'} onClick={() => setIndex(i)}>
              <img src={cameraPoster(s.id)} alt="" loading="lazy" />
              <span><b>{s.title}</b><small>{s.city}</small></span>
              {saved[s.id] && <i aria-label={x.saved}>✓</i>}
            </button>
          ))}
        </nav>
        <div className="lines-main">
          <div className="lines-stage" ref={stage} style={{ aspectRatio: String(ratio) }}
            onPointerMove={(event) => { if (points.length === 1) setHover(at(event)); }}
            onPointerDown={(event) => { const p = at(event); setPoints((list) => (list.length >= 2 ? [p] : [...list, p])); }}>
            <Player key={stream.id} stream={stream} onSize={setRatio} labels={x} />
            <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true">
              {current && <line className="lines-current" x1={current[0] * 1000} y1={current[1] * 1000} x2={current[2] * 1000} y2={current[3] * 1000} />}
              {fresh && <line className="lines-fresh" x1={fresh[0] * 1000} y1={fresh[1] * 1000} x2={fresh[2] * 1000} y2={fresh[3] * 1000} />}
              {points.map(([px, py], i) => <circle key={i} className="lines-dot" cx={px * 1000} cy={py * 1000} r="9" />)}
            </svg>
          </div>
          <div className="lines-bar">
            <strong>{stream.title} · {stream.city}</strong>
            <span className="muted small">{x.current} · {x.fresh} · {x.keys}</span>
            <div className="lines-actions">
              <button type="button" className="btn ghost-btn" onClick={() => setPoints([])} disabled={!points.length}>{x.clear}</button>
              <button type="button" className="btn primary-btn" onClick={() => void save()} disabled={!dev || points.length !== 2 || busy}>
                {busy ? x.saving : saved[stream.id] && !points.length ? x.saved : x.save}
              </button>
              <button type="button" className="btn ghost-btn" onClick={next}>{x.next}</button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
