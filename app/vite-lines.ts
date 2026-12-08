// Dev-server helper for laying counting lines by hand on the Lines page (#/lines, local dev server only).
//   GET  /__lines          -> collab/streams.json as it is on disk
//   POST /__lines          {id, line: [x1, y1, x2, y2]} -> writes the line into collab/streams.json and, for the
//                          pan-tilt-zoom Louisiana cameras, saves the view it was laid on (oracle/src/save-views.ts)
//   POST /__lines/restart  -> restarts the live show so the oracle counts with the new lines
// Only `vite serve` uses it (apply: 'serve'); nothing of it is in the built site.
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
const file = fileURLToPath(new URL('../collab/streams.json', import.meta.url));
type Zone = { axis: 'x' | 'y'; pos: number; roi: number[]; line?: number[] };
type Stream = { id: string; zone: Zone };

const round3 = (value: number) => Math.round(value * 1000) / 1000;
/** Louisiana DOTD cameras are pan-tilt-zoom: their reference view guards against an operator turning them. */
const turnable = (id: string) => id.startsWith('la-');

function send(res: ServerResponse, status: number, body: unknown) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(body));
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk: Buffer) => {
      raw += chunk;
      if (raw.length > 10_000) req.destroy(new Error('body too large'));
    });
    req.on('end', () => resolve(raw));
    req.on('error', reject);
  });
}

export function linesPlugin(): Plugin {
  return {
    name: 'crossline-lines',
    apply: 'serve',
    // Saving a line must not reload the page being drawn on.
    config: () => ({ server: { watch: { ignored: ['**/collab/streams.json', '**/collab/views.json'] } } }),
    configureServer(server) {
      server.middlewares.use('/__lines', (req, res) => {
        void (async () => {
          if (req.method === 'GET' && (req.url === '/' || req.url === '')) {
            send(res, 200, JSON.parse(readFileSync(file, 'utf8')));
            return;
          }
          if (req.method === 'POST' && req.url === '/restart') {
            const child = spawn('bash', ['scripts/show.sh', 'live'], {
              cwd: root, stdio: 'ignore', env: { ...process.env, TUNNEL: process.env.TUNNEL ?? 'ssh', BLINK_PROXY: process.env.BLINK_PROXY ?? '1' },
            });
            child.on('close', (code) => send(res, code === 0 ? 200 : 500, { ok: code === 0 }));
            return;
          }
          if (req.method !== 'POST') { send(res, 405, { error: 'method' }); return; }
          const { id, line } = JSON.parse(await readBody(req)) as { id?: string; line?: number[] };
          if (!Array.isArray(line) || line.length !== 4 || !line.every((v) => typeof v === 'number' && v >= 0 && v <= 1)) {
            send(res, 400, { error: 'line must be four fractions' });
            return;
          }
          const text = readFileSync(file, 'utf8');
          const streams = JSON.parse(text) as Stream[];
          const stream = streams.find((entry) => entry.id === id);
          if (!stream) { send(res, 404, { error: 'unknown camera' }); return; }
          const [x1, y1, x2, y2] = line.map(round3);
          const flat = Math.abs(x2 - x1) >= Math.abs(y2 - y1);
          const pad = 0.12;
          stream.zone = {
            ...stream.zone,
            axis: flat ? 'y' : 'x',
            pos: round3(flat ? (y1 + y2) / 2 : (x1 + x2) / 2),
            roi: [round3(Math.max(0, Math.min(x1, x2) - pad)), round3(Math.max(0, Math.min(y1, y2) - pad)),
              round3(Math.min(1, Math.max(x1, x2) + pad)), round3(Math.min(1, Math.max(y1, y2) + pad))],
            line: [x1, y1, x2, y2],
          };
          writeFileSync(file, `${JSON.stringify(streams, null, 2)}${text.endsWith('\n') ? '\n' : ''}`);
          if (!turnable(stream.id)) { send(res, 200, { ok: true, zone: stream.zone, view: false }); return; }
          // The id is one of the catalog's own (checked above), never free text.
          const child = spawn('npx', ['tsx', 'oracle/src/save-views.ts', 'save', stream.id], { cwd: root, shell: true, stdio: 'ignore' });
          child.on('close', (code) => send(res, 200, { ok: true, zone: stream.zone, view: code === 0 }));
        })().catch((error: unknown) => send(res, 500, { error: String(error) }));
      });
    },
  };
}
