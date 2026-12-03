import { GROUPS, type GroupCode } from '@/engine/types';
import { HOUSE_ANCHORS } from './layout';

/** Поля вокруг точек домика: крыша выше точки на крыше, крыльцо ниже точки на крыльце. */
const PAD = { x: 36, top: 60, bottom: 40 };

/** Прямоугольник в пикселях картинки площади (до масштаба K). */
export interface Rect { x0: number; y0: number; x1: number; y1: number }

const inside = (r: Rect, x: number, y: number): boolean => x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1;

/** Точки домика на картинке площади: крыша, окно, дверь, крыльцо, карниз. */
function pointsOf(g: GroupCode): (readonly [number, number])[] {
  const a = HOUSE_ANCHORS[g];
  return [[a.roof.x, a.roof.y], [a.window.x, a.window.y], [a.door.x, a.door.y], [a.porch.x, a.porch.y], ...a.eave];
}

/** Рамка домика: по его точкам с полями. */
const HOUSE_RECT = new Map<GroupCode, Rect>(GROUPS.map((g) => {
  const xs = pointsOf(g).map(([x]) => x);
  const ys = pointsOf(g).map(([, y]) => y);
  return [g, { x0: Math.min(...xs) - PAD.x, y0: Math.min(...ys) - PAD.top, x1: Math.max(...xs) + PAD.x, y1: Math.max(...ys) + PAD.bottom }];
}));

/**
 * Домик под точкой площади (координаты картинки площади, до масштаба K) или `null`. Табличка домика (`plates` — их
 * прямоугольники, как они стоят на площади) побеждает сразу: это самое естественное место для нажатия. Рамки соседних
 * домиков местами заходят друг на друга — тогда выбирается домик, к одной из точек которого (крыша, окно, дверь…) точка ближе.
 */
export function houseAt(x: number, y: number, plates: Partial<Record<GroupCode, Rect>> = {}): GroupCode | null {
  for (const g of GROUPS) {
    const r = plates[g];
    if (r && inside(r, x, y)) return g;
  }
  let best: GroupCode | null = null;
  let bestD = Infinity;
  for (const g of GROUPS) {
    if (!inside(HOUSE_RECT.get(g)!, x, y)) continue;
    const d = Math.min(...pointsOf(g).map(([px, py]) => Math.hypot(x - px, y - py)));
    if (d < bestD) [best, bestD] = [g, d];
  }
  return best;
}
