import { describe, expect, test } from 'vitest';
import { BREATH, breathPeriodMs, breathScale } from './breath';

const SIX = [0, 1, 2, 3, 4, 5];

describe('breathScale: дыхание Снегурочки в покое', () => {
  test('вес 0 — ровно обычный размер: из танца в покой без скачка', () => {
    for (const i of SIX) for (const t of [0, 777, 5000]) expect(breathScale(t, i, 0)).toEqual({ sx: 1, sy: 1 });
  });

  test('первая в начале часов — обычный размер', () => {
    const b = breathScale(0, 0, 1);
    expect(b.sy).toBeCloseTo(1, 9);
    expect(b.sx).toBeCloseTo(1, 9);
  });

  test('рост в пределах амплитуды, ширина — в обратную сторону и втрое меньше', () => {
    for (const i of SIX) {
      for (let t = 0; t < 10_000; t += 37) {
        const { sx, sy } = breathScale(t, i, 1);
        expect(Math.abs(sy - 1)).toBeLessThanOrEqual(BREATH.amp + 1e-12);
        expect(Math.abs(sx - 1)).toBeLessThanOrEqual(BREATH.amp / 3 + 1e-12);
        if (Math.abs(sy - 1) > 1e-9) expect(Math.sign(sx - 1)).toBe(-Math.sign(sy - 1));
      }
    }
  });

  test('амплитуда заметна: за период вдох доходит до края', () => {
    for (const i of SIX) {
      let top = 0;
      for (let t = 0; t < breathPeriodMs(i); t += 10) top = Math.max(top, breathScale(t, i, 1).sy - 1);
      expect(top).toBeGreaterThan(BREATH.amp * 0.99);
    }
  });

  test('повторяется через свой период; периоды 3–4,5 с', () => {
    for (const i of SIX) {
      const p = breathPeriodMs(i);
      expect(p).toBeGreaterThanOrEqual(3000);
      expect(p).toBeLessThanOrEqual(4500);
      for (const t of [0, 400, 2100]) expect(breathScale(t + p, i, 1).sy).toBeCloseTo(breathScale(t, i, 1).sy, 9);
    }
  });

  test('плавно: за кадр 1/30 с рост меняется меньше чем на десятую долю амплитуды', () => {
    for (const i of SIX) {
      for (let t = 0; t < 10_000; t += 33) {
        expect(Math.abs(breathScale(t + 33, i, 1).sy - breathScale(t, i, 1).sy)).toBeLessThan(BREATH.amp / 10);
      }
    }
  });

  test('дышат не в лад: в один момент у шести — шесть разных вдохов', () => {
    const at = SIX.map((i) => breathScale(1234, i, 1).sy.toFixed(6));
    expect(new Set(at).size).toBe(6);
  });

  test('вес 0,5 — половина отклонения', () => {
    const full = breathScale(900, 2, 1);
    const half = breathScale(900, 2, 0.5);
    expect(half.sy - 1).toBeCloseTo((full.sy - 1) / 2, 12);
    expect(half.sx - 1).toBeCloseTo((full.sx - 1) / 2, 12);
  });
});
