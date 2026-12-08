// Share card of a round result (1080x1080 PNG): the camera's picture with the gold counting line, the count,
// the winning side and, for a player, their win or their pick. DEMO round on devnet, test SOL.
import { fill, gameText } from './gameText';
import type { Lang } from './i18n';

type Side = 'under' | 'range' | 'over';

export type ResultCardInput = {
  roundId: string;
  cameraTitle?: string;
  city?: string;
  count: number;
  rangeLo: number;
  rangeHi: number;
  winner?: Side;
  voided: boolean;
  /** The player's own bet: the side, and the payout when it won. */
  mine?: { side: Side; payoutSol?: string; multiplier?: string };
  /** The stage video, when it is still showing this round's camera. */
  snapshot?: HTMLVideoElement | null;
  /** Counting line as fractions of the frame [x1, y1, x2, y2]. */
  line?: [number, number, number, number];
  lang: Lang;
};

const SIZE = 1080;
const PHOTO = 640;
const INSET = 72;
const FONT = '"Inter", system-ui, -apple-system, "Segoe UI", sans-serif';
const COLOR: Record<Side, string> = { under: '#f06a6a', range: '#f0c95a', over: '#34c77b' };
const GOLD = '#f0c95a';
const INK = '#f6f1e6';
const MUTED = '#b9b1a2';

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/** The camera picture, cover-fitted into the top of the card; false if there is none or it cannot be read. */
function drawPhoto(ctx: CanvasRenderingContext2D, video: HTMLVideoElement | null | undefined) {
  if (!video || !video.videoWidth || !video.videoHeight) return undefined;
  const scale = Math.max(SIZE / video.videoWidth, PHOTO / video.videoHeight);
  const rect = { w: video.videoWidth * scale, h: video.videoHeight * scale, x: 0, y: 0 };
  rect.x = (SIZE - rect.w) / 2;
  rect.y = (PHOTO - rect.h) / 2;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, SIZE, PHOTO); // cover-fit overflows the photo band; keep it inside
  ctx.clip();
  try {
    ctx.drawImage(video, rect.x, rect.y, rect.w, rect.h);
    ctx.getImageData(0, 0, 1, 1); // throws if the picture came from another origin without CORS
    return rect;
  } catch {
    return undefined;
  } finally {
    ctx.restore();
  }
}

/** Without a picture: a dark road in perspective. */
function drawRoad(ctx: CanvasRenderingContext2D) {
  const sky = ctx.createLinearGradient(0, 0, 0, PHOTO);
  sky.addColorStop(0, '#1d1a14');
  sky.addColorStop(1, '#0d0d0e');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, SIZE, PHOTO);
  ctx.strokeStyle = 'rgba(255, 255, 255, .08)';
  ctx.lineWidth = 3;
  for (let i = -4; i <= 4; i++) {
    ctx.beginPath();
    ctx.moveTo(SIZE / 2 + i * 22, 150);
    ctx.lineTo(SIZE / 2 + i * 260, PHOTO);
    ctx.stroke();
  }
  return { x: 0, y: 0, w: SIZE, h: PHOTO };
}

function drawLine(ctx: CanvasRenderingContext2D, rect: { x: number; y: number; w: number; h: number }, line: [number, number, number, number]) {
  const [x1, y1, x2, y2] = line.map((v, i) => (i % 2 ? rect.y + v * rect.h : rect.x + v * rect.w));
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(240, 201, 90, .35)';
  ctx.lineWidth = 22;
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 8;
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  ctx.fillStyle = GOLD;
  for (const [x, y] of [[x1, y1], [x2, y2]]) { ctx.beginPath(); ctx.arc(x, y, 10, 0, Math.PI * 2); ctx.fill(); }
}

export async function drawResultCard(input: ResultCardInput): Promise<Blob> {
  await document.fonts?.ready;
  const g = gameText[input.lang];
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas 2D context unavailable');
  const localSol = (sol: string) => (input.lang === 'tr' ? sol.replace('.', ',') : sol);

  ctx.fillStyle = '#0b0b0c';
  ctx.fillRect(0, 0, SIZE, SIZE);

  // Picture and line, fading into the card.
  const rect = drawPhoto(ctx, input.snapshot) ?? drawRoad(ctx);
  drawLine(ctx, rect, input.line ?? [0.12, 0.62, 0.88, 0.58]);
  const fade = ctx.createLinearGradient(0, PHOTO - 300, 0, PHOTO);
  fade.addColorStop(0, 'rgba(11, 11, 12, 0)');
  fade.addColorStop(1, 'rgba(11, 11, 12, 1)');
  ctx.fillStyle = fade;
  ctx.fillRect(0, PHOTO - 300, SIZE, 300);
  const top = ctx.createLinearGradient(0, 0, 0, 160);
  top.addColorStop(0, 'rgba(0, 0, 0, .55)');
  top.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = top;
  ctx.fillRect(0, 0, SIZE, 160);

  // Place chip and wordmark.
  const place = [input.cameraTitle, input.city && !input.cameraTitle?.includes(input.city) ? input.city : undefined].filter(Boolean).join(', ');
  ctx.font = `700 30px ${FONT}`;
  const chip = place ? `${fill(g.winCardRound, { id: input.roundId })} · ${place}` : fill(g.winCardRound, { id: input.roundId });
  const chipWidth = Math.min(ctx.measureText(chip).width, 640) + 76;
  ctx.fillStyle = 'rgba(8, 8, 8, .62)';
  roundRect(ctx, INSET - 16, 52, chipWidth, 58, 29);
  ctx.fill();
  ctx.fillStyle = '#e5484d';
  ctx.beginPath(); ctx.arc(INSET + 12, 81, 9, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = INK;
  ctx.fillText(chip, INSET + 34, 92, 640);
  ctx.font = `850 44px ${FONT}`;
  const line = ctx.measureText('line').width;
  ctx.fillStyle = GOLD;
  ctx.fillText('line', SIZE - INSET - line, 96);
  ctx.fillStyle = INK;
  ctx.fillText('Cross', SIZE - INSET - line - ctx.measureText('Cross').width, 96);

  // The count.
  ctx.fillStyle = INK;
  ctx.font = `850 190px ${FONT}`;
  const countText = input.voided ? '–' : String(input.count);
  ctx.fillText(countText, INSET - 6, 790);
  const countWidth = ctx.measureText(countText).width;
  ctx.font = `700 38px ${FONT}`;
  ctx.fillStyle = INK;
  ctx.fillText(input.voided ? g.voided : input.count === 1 ? g.cardCrossedOne : g.cardCrossed, INSET + countWidth + 28, 720, SIZE - 2 * INSET - countWidth - 28);
  ctx.font = `600 30px ${FONT}`;
  ctx.fillStyle = MUTED;
  const winnerText = input.voided ? g.cardVoid : input.winner ? fill(g.cardWinner, { outcome: g[input.winner] }) : '';
  ctx.fillText(winnerText, INSET + countWidth + 28, 772, SIZE - 2 * INSET - countWidth - 28);

  // The player's line: a win in large type, a loss as their pick.
  const headline = input.mine?.payoutSol ? fill(g.cardWon, { sol: localSol(input.mine.payoutSol) })
    : input.mine && !input.voided ? fill(g.cardPicked, { side: g[input.mine.side] }) : undefined;
  if (headline) {
    const won = Boolean(input.mine?.payoutSol);
    ctx.font = `850 ${won ? 76 : 52}px ${FONT}`;
    ctx.fillStyle = won ? '#3ddc84' : INK;
    ctx.fillText(headline, INSET, 878, SIZE - 2 * INSET - 200);
    if (won && input.mine?.multiplier) {
      const width = ctx.measureText(headline).width;
      ctx.font = `800 36px ${FONT}`;
      const badge = ctx.measureText(input.mine.multiplier).width + 36;
      ctx.fillStyle = 'rgba(240, 201, 90, .16)';
      roundRect(ctx, INSET + width + 22, 830, badge, 58, 14);
      ctx.fill();
      ctx.fillStyle = GOLD;
      ctx.fillText(input.mine.multiplier, INSET + width + 40, 872);
    }
  }

  // Under / Range / Over, the winner filled, the player's pick outlined.
  if (!input.voided) {
    const sides: Side[] = ['under', 'range', 'over'];
    const rules: Record<Side, string> = {
      under: `≤ ${input.rangeLo - 1}`, range: `${input.rangeLo}–${input.rangeHi}`, over: `≥ ${input.rangeHi + 1}`,
    };
    const gap = 16;
    const width = (SIZE - 2 * INSET - 2 * gap) / 3;
    sides.forEach((side, i) => {
      const x = INSET + i * (width + gap);
      const win = side === input.winner;
      ctx.fillStyle = win ? COLOR[side] : '#1a1917';
      roundRect(ctx, x, 912, width, 76, 18);
      ctx.fill();
      if (input.mine?.side === side) {
        ctx.strokeStyle = win ? '#ffffff' : COLOR[side];
        ctx.lineWidth = 4;
        roundRect(ctx, x + 2, 914, width - 4, 72, 16);
        ctx.stroke();
      }
      ctx.fillStyle = win ? (side === 'under' ? '#fff' : '#0b0b0c') : MUTED;
      ctx.font = `800 28px ${FONT}`;
      ctx.fillText(g[side], x + 22, 948, width - 44);
      ctx.font = `600 24px ${FONT}`;
      ctx.fillText(rules[side], x + 22, 976, width - 44);
    });
  }

  // Footer.
  ctx.font = `700 26px ${FONT}`;
  ctx.fillStyle = GOLD;
  ctx.fillText('hsankc.github.io/Cross-line', INSET, 1040);
  ctx.font = `600 22px ${FONT}`;
  ctx.fillStyle = MUTED;
  const demo = g.winCardDemo;
  ctx.fillText(demo, SIZE - INSET - ctx.measureText(demo).width, 1040);

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Result card PNG unavailable'))), 'image/png');
  });
}
