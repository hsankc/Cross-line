import { mkdir, writeFile } from 'node:fs/promises';
import { crc32, deflateSync } from 'node:zlib';

const output = new URL('../app/public/icons/', import.meta.url);
const SUPERSAMPLE = 4;
const palette = [
  [0x0b, 0x0d, 0x10], // Background
  [0xd4, 0xaf, 0x37], // Lane A
  [0x7a, 0x66, 0x25], // Lane B at 55% opacity on the background
  [0xf4, 0xef, 0xe3], // Counting line
  [0xf0, 0xc9, 0x5a], // Counting point
];

function quadraticPoints(start, control, end) {
  const steps = 64;
  return Array.from({ length: steps + 1 }, (_, step) => {
    const t = step / steps;
    const u = 1 - t;
    return start.map((value, axis) =>
      u * u * value + 2 * u * t * control[axis] + t * t * end[axis],
    );
  });
}

function strokeSegment(samples, side, [x0, y0], [x1, y1], radius, color) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const lengthSquared = dx * dx + dy * dy;
  const radiusSquared = radius * radius;
  const left = Math.max(0, Math.floor(Math.min(x0, x1) - radius));
  const right = Math.min(side, Math.ceil(Math.max(x0, x1) + radius));
  const top = Math.max(0, Math.floor(Math.min(y0, y1) - radius));
  const bottom = Math.min(side, Math.ceil(Math.max(y0, y1) + radius));

  for (let y = top; y < bottom; y++) {
    for (let x = left; x < right; x++) {
      const offsetX = x + 0.5 - x0;
      const offsetY = y + 0.5 - y0;
      const projection = lengthSquared === 0
        ? 0
        : Math.max(0, Math.min(1, (offsetX * dx + offsetY * dy) / lengthSquared));
      const distanceX = offsetX - projection * dx;
      const distanceY = offsetY - projection * dy;
      if (distanceX * distanceX + distanceY * distanceY <= radiusSquared) {
        samples[y * side + x] = color;
      }
    }
  }
}

function renderScanlines(size, markScale) {
  const side = size * SUPERSAMPLE;
  const samples = new Uint8Array(side * side);
  const scale = side * markScale / 64;
  const transform = ([x, y]) => [side / 2 + (x - 33) * scale, side / 2 + (y - 35) * scale];

  // LANE_A, LANE_B and COUNT from app/src/Logo.tsx, with thicker icon strokes.
  const strokes = [
    { points: quadraticPoints([16, 56], [22, 30], [52, 12]), width: 5, color: 1 },
    { points: quadraticPoints([28, 58], [33, 34], [60, 18]), width: 5, color: 2 },
    { points: [[6, 34], [58, 34]], width: 3.2, color: 3 },
    { points: [[26.4, 34], [26.4, 34]], width: 6.8, color: 4 },
  ];
  for (const { points, width, color } of strokes) {
    const scaledPoints = points.map(transform);
    for (let i = 1; i < scaledPoints.length; i++) {
      strokeSegment(samples, side, scaledPoints[i - 1], scaledPoints[i], width * scale / 2, color);
    }
  }

  // Average the supersampled pixels. Each PNG scanline starts with filter byte 0.
  const stride = 1 + size * 3;
  const scanlines = Buffer.alloc(stride * size);
  const sampleCount = SUPERSAMPLE ** 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let red = 0;
      let green = 0;
      let blue = 0;
      for (let sy = 0; sy < SUPERSAMPLE; sy++) {
        const row = (y * SUPERSAMPLE + sy) * side;
        for (let sx = 0; sx < SUPERSAMPLE; sx++) {
          const [r, g, b] = palette[samples[row + x * SUPERSAMPLE + sx]];
          red += r;
          green += g;
          blue += b;
        }
      }
      const pixel = y * stride + 1 + x * 3;
      scanlines[pixel] = Math.round(red / sampleCount);
      scanlines[pixel + 1] = Math.round(green / sampleCount);
      scanlines[pixel + 2] = Math.round(blue / sampleCount);
    }
  }
  return scanlines;
}

function pngChunk(type, data = Buffer.alloc(0)) {
  const chunk = Buffer.alloc(12 + data.length);
  chunk.writeUInt32BE(data.length, 0);
  chunk.write(type, 4, 'ascii');
  data.copy(chunk, 8);
  chunk.writeUInt32BE(crc32(chunk.subarray(4, 8 + data.length)), 8 + data.length);
  return chunk;
}

function renderPng(size, markScale) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8; // Bits per channel
  header[9] = 2; // Opaque RGB
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    pngChunk('IHDR', header),
    pngChunk('IDAT', deflateSync(renderScanlines(size, markScale), { level: 9 })),
    pngChunk('IEND'),
  ]);
}

await mkdir(output, { recursive: true });
const icons = [
  ['icon-192.png', 192, 0.97],
  ['icon-512.png', 512, 0.97],
  // Keep the entire mark within the central circle with an 80% diameter.
  ['maskable-512.png', 512, 0.72],
  ['apple-touch-icon.png', 180, 0.97],
];
for (const [name, size, markScale] of icons) {
  await writeFile(new URL(name, output), renderPng(size, markScale));
}
