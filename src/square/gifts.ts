import { P, TREE, type Pt } from './layout';

/** Сколько подарков стоит под ёлкой по одному; остальные — горкой. */
export const GIFTS_SHOWN = 30;
/** Ряды подарков полукругом перед ёлкой, от дальнего к ближнему. */
const ROWS = [9, 8, 7, 6];

/** Места подарков под ёлкой: первые 30 — по рядам полукругом, остальное — число в горке. */
export function giftSpots(n: number): { shown: Pt[]; heap: number } {
  const base = P(TREE.cx, TREE.baseY);
  const shown: Pt[] = [];
  ROWS.forEach((count, r) => {
    const rx = 250 + r * 30;
    const y0 = base.y - 30 + r * 34;
    for (let i = 0; i < count && shown.length < Math.min(n, GIFTS_SHOWN); i++) {
      const a = Math.PI * (0.12 + (0.76 * (i + 0.5)) / count);
      const jitter = ((i * 37 + r * 11) % 9) - 4;
      shown.push({ x: base.x - Math.cos(a) * rx + jitter, y: y0 + Math.sin(a) * 40 + jitter / 2 });
    }
  });
  return { shown, heap: Math.max(0, n - GIFTS_SHOWN) };
}

/** Где горка подарков: справа впереди. */
export const HEAP_SPOT: Pt = P(TREE.cx + 170, TREE.baseY + 70);
