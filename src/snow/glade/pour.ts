/**
 * Конфеты внутрь мешка (замечание владельца 07.12, порядок 08.12): мешок просвечивает, конфеты по одной падают в
 * горло и ложатся рядами снизу вверх. Без физики — каждая летит в своё место. Всё в долях ширины мешка: `x` — от
 * середины, `y` — вверх от низа клетки листа (кадр 5 «открытый мешок»: дно на 0,07, тело ±0,36, горло ±0,30,
 * край горла — `rim`).
 */
export const POUR = {
  /** Мест в мешке и горкой над горлом. */
  body: 21,
  heap: 3,
  /** Сколько мест занято до насыпания, если на мешке уже были конфеты. */
  fill: 0.5,
  /** Размер картинки конфеты. */
  candy: 0.16,
  rim: 0.84,
  spawnY: 1.2,
  flightMs: 450,
  spanMs: 2400,
  minMs: 90,
  maxMs: 300,
} as const;

export interface Slot {
  x: number;
  y: number;
  rot: number;
  /** Номер сладости в атласе, 0…11. */
  sweet: number;
}

/** Ряды снизу вверх: высота и места в ряду, в шахматку; последние два — горка над горлом. */
const ROWS: readonly (readonly [number, readonly number[]])[] = [
  [0.17, [-0.21, -0.07, 0.07, 0.21]],
  [0.29, [-0.14, 0, 0.14]],
  [0.41, [-0.21, -0.07, 0.07, 0.21]],
  [0.53, [-0.14, 0, 0.14]],
  [0.65, [-0.2, -0.07, 0.07, 0.2]],
  [0.77, [-0.14, 0, 0.14]],
  [0.88, [-0.07, 0.07]],
  [0.98, [0]],
];
const JITTER = 0.006;

/** Детерминированный генератор (mulberry32): одно зерно — одна раскладка. */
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

/** Все места в порядке заполнения: ряд за рядом снизу, внутри ряда — вперемешку; лёгкий разброс и поворот. */
export function pourSlots(seed: number): Slot[] {
  const r = rng(seed);
  const out: Slot[] = [];
  for (const [y, xs] of ROWS) {
    const row = [...xs];
    for (let i = row.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      [row[i], row[j]] = [row[j], row[i]];
    }
    for (const x of row) {
      out.push({ x: x + (r() - 0.5) * 2 * JITTER, y: y + (r() - 0.5) * 2 * JITTER, rot: r() * Math.PI * 2, sweet: Math.floor(r() * 12) });
    }
  }
  return out;
}

/**
 * Насыпание начисления `from → to`: сколько мест уже занято, сколько конфет видно, через сколько мс следующая и на
 * сколько растёт число за конфету (последняя доводит ровно до цели). Насыпание — не дольше ≈3 с.
 */
export function pourPlan(from: number, to: number): { prefill: number; count: number; intervalMs: number; step: number } {
  const prefill = from > 0 ? Math.round(POUR.fill * POUR.body) : 0;
  const room = POUR.body + POUR.heap - prefill;
  const n = to - from;
  const count = Math.max(1, Math.min(n, room));
  const intervalMs = Math.min(POUR.maxMs, Math.max(POUR.minMs, Math.round(POUR.spanMs / count)));
  return { prefill, count, intervalMs, step: n / count };
}

/** Откуда появляется `i`-я конфета: над горлом, ближе к середине. */
export function spawnOf(seed: number, i: number): { x: number; y: number } {
  const r = rng(seed * 131 + i * 7919 + 1);
  return { x: (r() - 0.5) * 0.24, y: POUR.spawnY };
}

/** Где конфета в доле `t` полёта (0…1): по горизонтали равномерно, вниз — с ускорением. */
export function candyPath(t: number, from: { x: number; y: number }, to: { x: number; y: number }): { x: number; y: number } {
  if (t >= 1) return { x: to.x, y: to.y };
  const k = Math.max(0, t);
  return { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k * k };
}
