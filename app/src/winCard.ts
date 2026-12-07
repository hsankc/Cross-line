import { fill, gameText } from './gameText';
import type { Lang } from './i18n';

type WinCardInput = {
  roundId: string;
  cameraTitle?: string;
  city?: string;
  count: number;
  rangeLo: number;
  rangeHi: number;
  winningSide: 'under' | 'range' | 'over';
  stakeSol: string;
  payoutSol: string;
  multiplierHundredths: bigint;
  lang: Lang;
};

export async function drawWinCard(input: WinCardInput): Promise<Blob> {
  await document.fonts?.ready;

  const size = 1080;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  const g = gameText[input.lang];
  const gold = '#e9b949';
  const ink = '#f4efe3';
  const muted = '#d4ccbb';
  const font = 'system-ui, -apple-system, "Segoe UI", sans-serif';
  const inset = 96;
  const width = size - 2 * inset;
  const site = 'hsankc.github.io/Cross-line';
  const localSol = (sol: string) => input.lang === 'tr'
    ? sol.replace(/[.,]/g, (separator) => separator === '.' ? ',' : '.') : sol;

  const win = fill(g.winCardPayout, { sol: localSol(input.payoutSol) });
  const whole = input.multiplierHundredths / 100n;
  const fraction = (input.multiplierHundredths % 100n).toString().padStart(2, '0');
  const multiplier = `${whole}${input.lang === 'tr' ? ',' : '.'}${fraction}×`;
  // Titles such as "Macedonia Square, Sofia" already name the city.
  const city = input.city && !input.cameraTitle?.includes(input.city) ? input.city : undefined;
  const place = [input.cameraTitle, city].filter(Boolean).join(', ');
  const round = fill(g.winCardRound, { id: input.roundId });
  const count = fill(input.count === 1 ? g.winCardVehicle : g.winCardVehicles, { count: input.count });
  const side = input.winningSide === 'range'
    ? `${g.range} ${fill(g.rangeRule, { lo: input.rangeLo, hi: input.rangeHi })}`
    : g[input.winningSide];

  const background = ctx.createLinearGradient(0, 0, size, size);
  background.addColorStop(0, '#19181a');
  background.addColorStop(1, '#09090a');
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = '#38342c';
  ctx.lineWidth = 2;
  ctx.strokeRect(48, 48, size - 96, size - 96);

  ctx.fillStyle = gold;
  ctx.font = `800 56px ${font}`;
  ctx.fillText('Crossline', inset, 163);
  ctx.fillRect(inset, 193, 80, 5);

  ctx.font = `750 42px ${font}`;
  const badgeWidth = Math.min(ctx.measureText(multiplier).width, 264) + 40;
  const winWidth = width - badgeWidth - 24;
  ctx.font = `800 92px ${font}`;
  const badgeX = inset + Math.min(ctx.measureText(win).width, winWidth) + 24;
  ctx.fillStyle = ink;
  ctx.fillText(win, inset, 453, winWidth);
  ctx.fillStyle = '#332917';
  ctx.fillRect(badgeX, 395, badgeWidth, 70);
  ctx.fillStyle = gold;
  ctx.font = `750 42px ${font}`;
  ctx.fillText(multiplier, badgeX + 20, 446, badgeWidth - 40);

  ctx.fillStyle = ink;
  ctx.font = `700 44px ${font}`;
  ctx.fillText(place ? `${round} · ${place}` : round, inset, 581, width);
  ctx.fillStyle = muted;
  ctx.font = `500 36px ${font}`;
  ctx.fillText(`${count} · ${fill(g.winCardWinner, { outcome: side })}`, inset, 650, width);
  ctx.font = `500 32px ${font}`;
  ctx.fillText(fill(g.winCardStake, { sol: localSol(input.stakeSol) }), inset, 716, width);

  // This card describes a DEMO round on devnet, using test SOL.
  ctx.fillStyle = '#38342c';
  ctx.fillRect(inset, 896, width, 2);
  ctx.fillStyle = muted;
  ctx.font = `600 26px ${font}`;
  ctx.fillText(`${site} · ${g.winCardDemo}`, inset, 957, width);

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Win card PNG unavailable'));
    }, 'image/png');
  });
}
