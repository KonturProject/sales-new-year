import { describe, expect, test } from 'vitest';
import { GROUPS } from '@/engine/types';
import { houseAt, type Rect } from './houseHit';
import { GROUP_STYLE, HOUSE_ANCHORS, SHOP, TREE } from './layout';

describe('houseAt: какой домик под курсором (координаты площади)', () => {
  test('дверь, окно, крыша и табличка домика — этот домик', () => {
    for (const g of GROUPS) {
      const a = HOUSE_ANCHORS[g];
      for (const [name, p] of [['дверь', a.door], ['окно', a.window], ['крыша', a.roof], ['крыльцо', a.porch]] as const) {
        expect(houseAt(p.x, p.y), `${g} ${name}`).toBe(g);
      }
    }
  });

  test('ёлка, прилавок Круэллы и пустой снег — не домик', () => {
    expect(houseAt(TREE.cx, TREE.baseY - 200)).toBeNull();
    expect(houseAt(...SHOP.counter)).toBeNull();
    expect(houseAt(836, 900)).toBeNull();
  });

  test('табличка домика — её домик по всей площади таблички, даже рядом с карнизом соседа', () => {
    // таблички как на площади (в пикселях картинки): центр — home + 22, у Льва сдвинута на 20 влево; ~150×32
    const plates = Object.fromEntries(GROUPS.map((g) => {
      const [hx, hy] = GROUP_STYLE[g].home;
      const cx = hx + (g === 'СР1' ? -20 : 0);
      return [g, { x0: cx - 75, y0: hy + 6, x1: cx + 75, y1: hy + 38 }];
    })) as Record<(typeof GROUPS)[number], Rect>;
    for (const g of GROUPS) {
      const r = plates[g];
      for (let x = r.x0 + 2; x < r.x1; x += 12) for (let y = r.y0 + 2; y < r.y1; y += 8) expect(houseAt(x, y, plates), `${g} табличка ${x},${y}`).toBe(g);
    }
  });
});
