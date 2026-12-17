/**
 * Салют финала (спека финала, раздел 9а): залпы pixelfx над площадью. План — чистый: где и когда рвётся залп, ракета
 * это с земли или разрыв в небе, какой палитрой. Координаты — доли кадра площади (0…1), время — от начала салюта.
 */
export interface Salvo {
  atMs: number;
  x: number;
  y: number;
  kind: 'rocket' | 'burst';
  /** рампа от тёмного к светлому: предпоследний — цвет группы, последний — белый */
  palette: string[];
}

/** Салют идёт не дольше этого; залпы — в полосе неба над домиками. */
const SPAN_MS = 8400;
const X = [0.12, 0.88] as const;
const Y = [0.08, 0.28] as const;

/** Детерминированный генератор (mulberry32): одно зерно — один салют. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const hex2 = (n: number) => Math.round(Math.min(255, Math.max(0, n))).toString(16).padStart(2, '0');
/** Цвет `#rrggbb`, затемнённый до доли `k` яркости. */
function shade(color: string, k: number): string {
  const v = Number.parseInt(color.slice(1), 16);
  return `#${hex2(((v >> 16) & 255) * k)}${hex2(((v >> 8) & 255) * k)}${hex2((v & 255) * k)}`;
}

/** Рампа залпа из цвета группы: три тени, сам цвет, белый. */
export function salvoPalette(color: string): string[] {
  return [shade(color, 0.22), shade(color, 0.45), shade(color, 0.72), color.toLowerCase(), '#ffffff'];
}

/**
 * Залпы: ёлка полная — 12, иначе 6; в лёгком режиме вдвое меньше. Каждый третий — ракета с земли, остальные — разрывы.
 * Соседние залпы — по разные стороны от середины, чтобы небо заполнялось ровно.
 */
export function salvoPlan(o: { full: boolean; low: boolean; seed: number; colors: readonly string[] }): Salvo[] {
  const r = rng(o.seed);
  const n = (o.full ? 12 : 6) / (o.low ? 2 : 1);
  const step = n > 1 ? SPAN_MS / (n - 1) : 0;
  const out: Salvo[] = [];
  for (let i = 0; i < n; i++) {
    const side = i % 2 === 0 ? [X[0], 0.5] : [0.5, X[1]];
    out.push({
      atMs: Math.round(Math.min(SPAN_MS, i * step + (i ? r() * step * 0.3 : 0))),
      x: side[0]! + r() * (side[1]! - side[0]!),
      y: Y[0] + r() * (Y[1] - Y[0]),
      kind: i % 3 === 0 ? 'rocket' : 'burst',
      palette: salvoPalette(o.colors[i % o.colors.length] ?? '#ffffff'),
    });
  }
  return out;
}
