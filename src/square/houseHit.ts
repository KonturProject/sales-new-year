import { GROUPS, type GroupCode } from '@/engine/types';
import { GROUP_STYLE, HOUSE_ANCHORS } from './layout';

/** Поля вокруг точек домика: крыша выше точки на крыше, табличка шире своего центра. */
const PAD = { x: 36, top: 60, bottom: 40 };
/** Табличка под домиком: центр — `home` + 44 по y, примерно 300×64. */
const PLATE = { w: 150, h: 36 };

interface Rect { x0: number; y0: number; x1: number; y1: number }

/** Точки домика: крыша, окно, дверь, крыльцо, карниз, табличка. */
function pointsOf(g: GroupCode): (readonly [number, number])[] {
  const a = HOUSE_ANCHORS[g];
  const [hx, hy] = GROUP_STYLE[g].home;
  return [[a.roof.x, a.roof.y], [a.window.x, a.window.y], [a.door.x, a.door.y], [a.porch.x, a.porch.y], ...a.eave, [hx, hy + 44]];
}

/** Рамка домика на картинке площади: по точкам крыши, окна, двери, крыльца, карниза и таблички. */
const HOUSE_RECT: Record<GroupCode, Rect> = Object.fromEntries(GROUPS.map((g) => {
  const a = HOUSE_ANCHORS[g];
  const [hx, hy] = GROUP_STYLE[g].home;
  const xs = [a.roof.x, a.window.x, a.door.x, a.porch.x, ...a.eave.map(([x]) => x), hx - PLATE.w, hx + PLATE.w];
  const ys = [a.roof.y, a.window.y, a.door.y, a.porch.y, ...a.eave.map(([, y]) => y), hy + 44 + PLATE.h];
  return [g, { x0: Math.min(...xs) - PAD.x, y0: Math.min(...ys) - PAD.top, x1: Math.max(...xs) + PAD.x, y1: Math.max(...ys) + PAD.bottom }];
})) as Record<GroupCode, Rect>;

/**
 * Домик под точкой площади (координаты картинки площади, до масштаба K) или `null`. Рамки соседних домиков местами
 * заходят друг на друга — тогда выбирается домик, к одной из точек которого (крыша, окно, дверь…) точка ближе.
 */
export function houseAt(x: number, y: number): GroupCode | null {
  let best: GroupCode | null = null;
  let bestD = Infinity;
  for (const g of GROUPS) {
    const r = HOUSE_RECT[g];
    if (x < r.x0 || x > r.x1 || y < r.y0 || y > r.y1) continue;
    const d = Math.min(...pointsOf(g).map(([px, py]) => Math.hypot(x - px, y - py)));
    if (d < bestD) [best, bestD] = [g, d];
  }
  return best;
}
