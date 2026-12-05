/**
 * Табличка под Снегурочкой — «снежная» (выбор владельца 06.12, вариант Б): белая с голубым, снежинки по краям,
 * шрифт Marmelad; своя группа — золотая. Phaser красит текст одним цветом, поэтому табличка — картинка с холста.
 */
export const PLATE = {
  snow: { top: '#ffffff', bottom: '#dfe8fb', border: '#c9d6f5', text: '#24306e', flake: '#6f86d6' },
  own: { top: '#ffe27a', bottom: '#f0b13d', border: '#fff3dc', text: '#3a2208', flake: '#b5541f' },
  font: 'Marmelad, serif',
  /** Плотность холста: картинка рисуется вдвое крупнее и уменьшается — края и буквы чёткие. */
  k: 2,
  /** Поле под тень вокруг таблички, в пикселях холста. */
  margin: 8,
} as const;

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Холст таблички для шрифта `fs` пикселей кадра; сама табличка начинается на `PLATE.margin` от краёв холста. */
export function plateCanvas(title: string, own: boolean, fs: number): HTMLCanvasElement {
  const c = own ? PLATE.own : PLATE.snow;
  const f = fs * PLATE.k;
  const m = PLATE.margin;
  const font = `${f}px ${PLATE.font}`;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  ctx.font = font;
  const flake = '❄';
  const gap = f * 0.3;
  const fw = ctx.measureText(flake).width;
  const tw = ctx.measureText(title).width;
  const line = 1.5 * PLATE.k;
  const padX = f * 0.6;
  const w = Math.ceil(tw + 2 * (fw + gap) + 2 * padX + 2 * line);
  const h = Math.ceil(f * 1.15 + f * 0.5);
  canvas.width = w + 2 * m;
  canvas.height = h + 2 * m;
  const r = Math.min(h / 2, f * 0.55);
  // заливка с мягкой тенью, затем рамка и текст (размер холста сбросил состояние — шрифт заново)
  ctx.save();
  ctx.shadowColor = 'rgba(27, 37, 96, 0.35)';
  ctx.shadowBlur = 5 * PLATE.k;
  ctx.shadowOffsetY = 1.5 * PLATE.k;
  roundRect(ctx, m, m, w, h, r);
  const grad = ctx.createLinearGradient(0, m, 0, m + h);
  grad.addColorStop(0, c.top);
  grad.addColorStop(1, c.bottom);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.restore();
  roundRect(ctx, m + line / 2, m + line / 2, w - line, h - line, r);
  ctx.lineWidth = line;
  ctx.strokeStyle = c.border;
  ctx.stroke();
  ctx.font = font;
  ctx.textBaseline = 'middle';
  const y = m + h / 2 + f * 0.04;
  let x = m + line + padX;
  ctx.fillStyle = c.flake;
  ctx.fillText(flake, x, y);
  x += fw + gap;
  ctx.fillStyle = c.text;
  ctx.fillText(title, x, y);
  x += tw + gap;
  ctx.fillStyle = c.flake;
  ctx.fillText(flake, x, y);
  return canvas;
}
