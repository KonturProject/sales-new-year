import { describe, expect, test } from 'vitest';
import { GROUPS } from '@/engine/types';
import { houseAt } from './houseHit';
import { GROUP_STYLE, HOUSE_ANCHORS, SHOP, TREE } from './layout';

describe('houseAt: какой домик под курсором (координаты площади)', () => {
  test('дверь, окно, крыша и табличка домика — этот домик', () => {
    for (const g of GROUPS) {
      const a = HOUSE_ANCHORS[g];
      for (const [name, p] of [['дверь', a.door], ['окно', a.window], ['крыша', a.roof], ['крыльцо', a.porch]] as const) {
        expect(houseAt(p.x, p.y), `${g} ${name}`).toBe(g);
      }
      const [hx, hy] = GROUP_STYLE[g].home;
      expect(houseAt(hx, hy + 44), `${g} табличка`).toBe(g);
    }
  });

  test('ёлка, прилавок Круэллы и пустой снег — не домик', () => {
    expect(houseAt(TREE.cx, TREE.baseY - 200)).toBeNull();
    expect(houseAt(...SHOP.counter)).toBeNull();
    expect(houseAt(836, 1000)).toBeNull();
  });
});
