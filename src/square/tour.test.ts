import { describe, expect, test } from 'vitest';
import type { Hung } from '@/engine/tree';
import { buy } from '@/engine/testkit';
import { tourDue, tourPicks } from './tour';

const at = (hm: string, date = '2026-12-10') => `${date}T${hm}:00+03:00`;

describe('tourDue: облёт ёлки раз в час', () => {
  test('в 10:30 пора, в 10:29 — ещё нет', () => {
    expect(tourDue(at('10:30'), null, true)).toBe(true);
    expect(tourDue(at('10:29'), null, true)).toBe(false);
  });
  test('не дважды за час, но в следующий час снова', () => {
    expect(tourDue(at('10:45'), at('10:31'), true)).toBe(false);
    expect(tourDue(at('11:30'), at('10:31'), true)).toBe(true);
  });
  test('вчерашний облёт в тот же час не мешает сегодняшнему', () => {
    expect(tourDue(at('11:30'), at('11:40', '2026-12-09'), true)).toBe(true);
  });
  test('с 10 до 18: в 9:30 и 18:30 облёта нет, в 17:59 — есть', () => {
    expect(tourDue(at('09:30'), null, true)).toBe(false);
    expect(tourDue(at('17:59'), null, true)).toBe(true);
    expect(tourDue(at('18:30'), null, true)).toBe(false);
  });
  test('в выходной облёта нет', () => {
    expect(tourDue(at('11:30', '2026-12-12'), null, false)).toBe(false);
  });
});

describe('tourPicks: какие именные игрушки показать', () => {
  const hung = (purchaseId: number, employeeId: string | null): Hung => ({ purchaseId, slot: purchaseId, item: 1, group: 'СР1', employeeId });
  test('только именные; сначала с записками, внутри — новые раньше; не больше n', () => {
    const h = [hung(1, 'a'), hung(2, null), hung(3, 'b'), hung(4, 'c'), hung(5, 'd'), hung(6, 'e'), hung(7, 'f'), hung(8, 'g')];
    const purchases = [
      buy(1, 'СР1', 1, 1, { employeeId: 'a', note: 'Спасибо!' }),
      buy(3, 'СР1', 1, 3, { employeeId: 'b' }),
      buy(4, 'СР1', 1, 4, { employeeId: 'c', note: 'За декабрь' }),
      buy(5, 'СР1', 1, 5, { employeeId: 'd', note: '   ' }),
      buy(6, 'СР1', 1, 6, { employeeId: 'e' }),
      buy(7, 'СР1', 1, 7, { employeeId: 'f' }),
      buy(8, 'СР1', 1, 8, { employeeId: 'g' }),
    ];
    expect(tourPicks(h, purchases)).toEqual([4, 1, 8, 7, 6]);
    expect(tourPicks(h, purchases, 2)).toEqual([4, 1]);
  });
  test('именных нет — пусто', () => {
    expect(tourPicks([hung(1, null)], [buy(1, 'СР1', 1, 1)])).toEqual([]);
  });
});
