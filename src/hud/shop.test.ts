import { describe, expect, test } from 'vitest';
import { buildFacts } from '@/data/facts';
import { emptySnapshot } from '@/data/testkit';
import { buy } from '@/engine/testkit';
import { shopLines } from './shop';

describe('shopLines: «Сегодня в лавке» на ТВ', () => {
  test('шесть общих игрушек открытого яруса с ценами и игрушка дня, пока она в продаже', () => {
    const s = emptySnapshot(1);
    const l = shopLines(s, buildFacts(s, '2026-12-10'));
    expect(l.tier).toBe(1);
    expect(l.toys.map((t) => [t.name, t.price])).toEqual([
      ['Красный шар', 4], ['Синий шар со снежинкой', 5], ['Золотой шар', 6], ['Еловая ветка с лентой', 4], ['Леденец', 5], ['Бубенцы', 6],
    ]);
    expect(l.toys[0]!.art).toBe('toy-01');
    expect(l.day).toEqual({ art: 'toy-502', name: 'Музыкальная шкатулка' });
  });

  test('игрушку дня купили или 18:00 — её нет в панели', () => {
    const bought = emptySnapshot(1, { purchases: [buy(1, 'СР5', 502, 30, { date: '2026-12-10' })] });
    expect(shopLines(bought, buildFacts(bought, '2026-12-10')).day).toBeNull();
    const late = emptySnapshot(1, { serverNow: '2026-12-10T18:00:00+03:00' });
    expect(shopLines(late, buildFacts(late, '2026-12-10')).day).toBeNull();
  });

  test('игрушка дня, купленная во время показа, остаётся в панели, пока сцена покупки ждёт', () => {
    const s = emptySnapshot(1, { purchases: [buy(1, 'СР5', 502, 30, { date: '2026-12-10' })] });
    expect(shopLines(s, buildFacts(s, '2026-12-10'), new Set([1])).day).toEqual({ art: 'toy-502', name: 'Музыкальная шкатулка' });
  });
});
