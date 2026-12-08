// Guards against a turned camera. The Louisiana DOTD cameras are pan-tilt-zoom: when an operator turns or
// zooms one, its counting line no longer lies across the lanes and the count would be wrong. Each such
// camera has a reference view in collab/views.json (a 48x32 thumbnail saved when its line was laid by eye);
// a round only opens on it while the camera still shows that view. Cameras without a reference are fixed.
import { readFileSync, writeFileSync } from 'node:fs';
import type { Frame } from './frames.ts';

const W = 48;
const H = 32;
/** The top of the frame (timestamp and title banners) is left out. */
const TOP = 0.2;
/** Below this edge-map correlation the camera shows another view (measured: same view 0.76-1.00, other views 0.35 at most). */
export const VIEW_MIN = Number(process.env.VIEW_MIN ?? 0.5);

const FILE = new URL('../../collab/views.json', import.meta.url);

/** 48x32 grayscale thumbnail of the frame below the banners (box average over every other pixel). */
export function thumbnail(frame: Frame): Uint8Array {
  const out = new Uint8Array(W * H);
  const top = Math.floor(frame.height * TOP);
  const height = frame.height - top;
  for (let ty = 0; ty < H; ty++) {
    const ya = top + Math.floor(ty * height / H);
    const yb = Math.max(ya + 1, top + Math.floor((ty + 1) * height / H));
    for (let tx = 0; tx < W; tx++) {
      const xa = Math.floor(tx * frame.width / W);
      const xb = Math.max(xa + 1, Math.floor((tx + 1) * frame.width / W));
      let sum = 0;
      let n = 0;
      for (let y = ya; y < yb; y += 2) {
        for (let x = xa; x < xb; x += 2) {
          const i = (y * frame.width + x) * 3;
          sum += frame.data[i] * 0.299 + frame.data[i + 1] * 0.587 + frame.data[i + 2] * 0.114;
          n++;
        }
      }
      out[ty * W + tx] = Math.round(sum / n);
    }
  }
  return out;
}

/** Sobel edge strength of a thumbnail, normalised to mean 0 and variance 1 (so light and contrast drop out). */
function edges(view: Uint8Array): Float64Array {
  const out = new Float64Array((W - 2) * (H - 2));
  const at = (x: number, y: number) => view[y * W + x];
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      const gx = at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x - 1, y) - at(x - 1, y + 1);
      const gy = at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x, y - 1) - at(x + 1, y - 1);
      out[(y - 1) * (W - 2) + x - 1] = Math.hypot(gx, gy);
    }
  }
  const mean = out.reduce((sum, value) => sum + value, 0) / out.length;
  const sd = Math.sqrt(out.reduce((sum, value) => sum + (value - mean) ** 2, 0) / out.length) || 1;
  return out.map(value => (value - mean) / sd);
}

/** Correlation of two views' edge maps: near 1 for the same view, near 0 for an unrelated one. */
export function viewSimilarity(a: Uint8Array, b: Uint8Array) {
  const ea = edges(a);
  const eb = edges(b);
  let sum = 0;
  for (let i = 0; i < ea.length; i++) sum += ea[i] * eb[i];
  return sum / ea.length;
}

export const encodeView = (view: Uint8Array) => Buffer.from(view).toString('base64');
export const decodeView = (text: string) => new Uint8Array(Buffer.from(text, 'base64'));

export function loadViews(): Record<string, string> {
  try {
    return JSON.parse(readFileSync(FILE, 'utf8')) as Record<string, string>;
  } catch {
    return {};
  }
}

export function saveViews(views: Record<string, string>) {
  writeFileSync(FILE, `${JSON.stringify(views, null, 2)}\n`);
}
