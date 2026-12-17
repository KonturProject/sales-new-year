import { describe, expect, test } from 'vitest';
import { salvoPlan } from './salute';

describe('salvoPlan: залпы салюта финала', () => {
  test('полная ёлка — 12 залпов, неполная — 6, лёгкий режим — вдвое меньше', () => {
    const colors = ['#c8473b', '#4f9a52'];
    expect(salvoPlan({ full: true, low: false, seed: 1, colors })).toHaveLength(12);
    expect(salvoPlan({ full: false, low: false, seed: 1, colors })).toHaveLength(6);
    expect(salvoPlan({ full: true, low: true, seed: 1, colors })).toHaveLength(6);
    expect(salvoPlan({ full: false, low: true, seed: 1, colors })).toHaveLength(3);
  });

  test('залпы — в полосе неба над домиками, по времени по возрастанию, всё за 9 с', () => {
    const plan = salvoPlan({ full: true, low: false, seed: 3, colors: ['#ffffff'] });
    for (const s of plan) {
      expect(s.x).toBeGreaterThanOrEqual(0.12);
      expect(s.x).toBeLessThanOrEqual(0.88);
      expect(s.y).toBeGreaterThanOrEqual(0.06);
      expect(s.y).toBeLessThanOrEqual(0.3);
      expect(s.atMs).toBeGreaterThanOrEqual(0);
      expect(s.atMs).toBeLessThanOrEqual(9000);
    }
    for (let i = 1; i < plan.length; i++) expect(plan[i]!.atMs).toBeGreaterThanOrEqual(plan[i - 1]!.atMs);
  });

  test('палитра — рампа из пяти цветов: предпоследний — цвет группы по кругу, последний — белый', () => {
    const a = salvoPlan({ full: false, low: false, seed: 5, colors: ['#c8473b', '#3f7fc4'] });
    expect(a.map((s) => s.palette.length)).toEqual([5, 5, 5, 5, 5, 5]);
    expect(a.map((s) => s.palette.at(-2))).toEqual(['#c8473b', '#3f7fc4', '#c8473b', '#3f7fc4', '#c8473b', '#3f7fc4']);
    expect(a.every((s) => s.palette.at(-1) === '#ffffff')).toBe(true);
  });

  test('одно зерно — один план; другое зерно — другие места', () => {
    const o = { full: true, low: false, colors: ['#c8473b'] };
    expect(salvoPlan({ ...o, seed: 7 })).toEqual(salvoPlan({ ...o, seed: 7 }));
    expect(salvoPlan({ ...o, seed: 8 }).map((s) => s.x)).not.toEqual(salvoPlan({ ...o, seed: 7 }).map((s) => s.x));
  });

  test('часть залпов — ракеты с земли, часть — разрывы в небе', () => {
    const kinds = new Set(salvoPlan({ full: true, low: false, seed: 2, colors: ['#ffffff'] }).map((s) => s.kind));
    expect(kinds).toEqual(new Set(['rocket', 'burst']));
  });
});
