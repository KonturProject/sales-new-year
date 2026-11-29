import { describe, expect, test } from 'vitest';
import { GHOST, starLook } from './star';

const rgb = (c: number) => [(c >> 16) & 255, (c >> 8) & 255, c & 255];

describe('starLook: звезда на макушке разгорается с каждым заполненным ярусом', () => {
  test('ярусов нет — бледный силуэт, без сияния', () => {
    expect(starLook(0)).toEqual({ tint: GHOST, alpha: 0.45, glow: false });
  });

  test('все пять — полный цвет и сияние', () => {
    expect(starLook(5)).toEqual({ tint: 0xffffff, alpha: 1, glow: true });
  });

  test('каждый ярус ярче прежнего: прозрачность и каждый канал цвета растут', () => {
    for (let s = 1; s <= 5; s++) {
      const a = starLook(s - 1);
      const b = starLook(s);
      expect(b.alpha).toBeGreaterThan(a.alpha);
      rgb(b.tint).forEach((v, i) => expect(v).toBeGreaterThanOrEqual(rgb(a.tint)[i]!));
    }
  });

  test('за пределами 0..5 — как ближайший край', () => {
    expect(starLook(-1)).toEqual(starLook(0));
    expect(starLook(7)).toEqual(starLook(5));
  });
});
