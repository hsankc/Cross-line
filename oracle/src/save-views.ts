// Reference views for the turned-camera guard (view-check.ts). DEMO, devnet.
// Save the current view of cameras whose counting line was just checked by eye:
//   npx tsx oracle/src/save-views.ts save <camera id> [...]
// Print how well every camera with a reference still matches it:
//   npx tsx oracle/src/save-views.ts check
import { trafficStreams } from '../../client/src/live-video.ts';
import { videoFrames } from './live-video-frames.ts';
import { decodeView, encodeView, loadViews, saveViews, thumbnail, VIEW_MIN, viewSimilarity } from './view-check.ts';

async function currentView(url: string) {
  for await (const frame of videoFrames(url, true, 10, { fps: 1 })) return thumbnail(frame);
  throw new Error('no frame');
}

const [mode, ...ids] = process.argv.slice(2);
const views = loadViews();
if (mode === 'save') {
  const unknown = ids.filter(id => !trafficStreams.some(stream => stream.id === id));
  if (!ids.length || unknown.length) throw new Error(`camera ids needed${unknown.length ? `; unknown: ${unknown.join(', ')}` : ''}`);
  await Promise.all(ids.map(async id => {
    views[id] = encodeView(await currentView(trafficStreams.find(stream => stream.id === id)!.hlsUrl));
    console.log(`${id}: saved`);
  }));
  saveViews(views);
} else if (mode === 'check') {
  await Promise.all(Object.entries(views).map(async ([id, saved]) => {
    const stream = trafficStreams.find(entry => entry.id === id);
    if (!stream) return;
    const similarity = viewSimilarity(decodeView(saved), await currentView(stream.hlsUrl).catch(() => new Uint8Array(48 * 32)));
    console.log(`${id}: ${similarity.toFixed(2)} ${similarity < VIEW_MIN ? 'TURNED' : 'ok'}`);
  }));
} else {
  console.log('usage: save-views.ts save <camera id> [...] | check');
}
process.exit(0);
