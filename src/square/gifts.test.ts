import { describe, expect, test } from 'vitest';
import { GIFTS_SHOWN, giftSpots } from './gifts';

describe('giftSpots: подарки под ёлкой', () => {
  test('до 30 — каждый на своём месте, места не совпадают и стоят перед ёлкой', () => {
    const spots = giftSpots(30);
    expect(spots.shown).toHaveLength(30);
    expect(spots.heap).toBe(0);
    const keys = new Set(spots.shown.map((p) => `${Math.round(p.x)}:${Math.round(p.y)}`));
    expect(keys.size).toBe(30);
    expect(spots.shown.every((p) => p.y > 1300 && p.y < 1560 && p.x > 1300 && p.x < 2100)).toBe(true);
  });

  test('больше 30 — 30 видно, остальное в горке', () => {
    expect(giftSpots(47)).toMatchObject({ heap: 17 });
    expect(giftSpots(47).shown).toHaveLength(GIFTS_SHOWN);
  });

  test('глубина по y: передние рисуются поверх задних', () => {
    const ys = giftSpots(12).shown.map((p) => p.y);
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(20);
  });
});
