import { describe, expect, test } from 'vitest';
import { GROUPS } from '@/engine/types';
import { GLADE_SPOTS, GLADE_STAGE, figureHeight, figureWidth, sackOffset, sackSize, spotScale } from './layout';

describe('раскладка круга', () => {
  test('масштаб и рост по глубине', () => {
    expect(spotScale(57)).toBe(0.8);
    expect(spotScale(87)).toBeCloseTo(1.07, 10);
    expect(figureHeight(89, false)).toBeGreaterThan(figureHeight(57, false));
    expect(figureHeight(57, true)).toBeGreaterThan(figureHeight(57, false));
    expect(figureWidth(57, false)).toBeCloseTo(figureHeight(57, false) * 89 / 160, 10);
  });

  test('мешок: пустой, рост ограничен, в миниатюре крупнее', () => {
    const empty = sackSize(0, 57, false);
    expect(empty.w).toBeCloseTo(4, 10);
    expect(empty.h).toBeCloseTo(1.8, 10);
    expect(sackSize(null, 57, false)).toEqual(empty);
    expect(sackSize(200, 57, false).w).toBe(sackSize(130, 57, false).w);
    expect(sackSize(65, 57, true).w).toBeGreaterThan(sackSize(65, 57, false).w);
    expect(sackSize(65, 57, false).h).toBeCloseTo(sackSize(65, 57, false).w * 1.05, 10);
    expect(sackOffset(4)).toBeCloseTo(-2.96, 10);
  });

  test('шестеро в круге: слева СР1, СР2, СР6, справа СР3, СР5, СР9', () => {
    expect(Object.keys(GLADE_SPOTS).sort()).toEqual([...GROUPS].sort());
    expect(GROUPS.filter((g) => GLADE_SPOTS[g].right)).toEqual(['СР3', 'СР5', 'СР9']);
    expect(GLADE_SPOTS['СР1']).toEqual({ x: 38, y: 57, right: false });
    expect(GLADE_SPOTS['СР9']).toEqual({ x: 64, y: 89, right: true });
    expect(GLADE_STAGE).toEqual({ x: 50, y: 72, w: 24, h: 10.5 });
  });
});
