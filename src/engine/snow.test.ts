import { describe, expect, test } from 'vitest';
import { candies, snowCardWeek, snowWeekOf, weekKop, weekResult, type MoneyDay } from './snow';
import { GROUPS, type GroupCode } from './types';

const d = (date: string, group: GroupCode, kop: number): MoneyDay => ({ date, group, kop });

describe('недели Снегурочек', () => {
  test('snowWeekOf: границы недель', () => {
    expect(['2026-12-01', '2026-12-06', '2026-12-28', '2026-12-30'].map(snowWeekOf)).toEqual([null, null, null, null]);
    expect(['2026-12-07', '2026-12-12', '2026-12-13', '2026-12-14', '2026-12-20', '2026-12-21', '2026-12-27'].map(snowWeekOf)).toEqual([1, 1, 1, 2, 2, 3, 3]);
  });

  test('snowCardWeek: до игры, выходные в своей неделе, после', () => {
    const at = (date: string) => { const r = snowCardWeek(date); return [r.week.n, r.phase]; };
    expect(['2026-12-04', '2026-12-10', '2026-12-13', '2026-12-14', '2026-12-19', '2026-12-27', '2026-12-28', '2026-12-30'].map(at)).toEqual([
      [1, 'before'], [1, 'running'], [1, 'running'], [2, 'running'], [2, 'running'], [3, 'running'], [3, 'over'], [3, 'over']]);
  });

  test('weekKop: только своя группа и дни недели', () => {
    const m = [d('2026-12-06', 'СР1', 100), d('2026-12-07', 'СР1', 200), d('2026-12-11', 'СР1', 300), d('2026-12-13', 'СР1', 400), d('2026-12-14', 'СР1', 800), d('2026-12-07', 'СР2', 999)];
    expect(weekKop(m, 'СР1', 1)).toBe(900);
  });
});

describe('конфеты', () => {
  test('candies: вниз, без потолка; нет плана — null', () => {
    expect(candies(12_499, 10_000)).toEqual({ pct: 124.99, candies: 124 });
    expect(candies(25_000, 20_000)).toEqual({ pct: 125, candies: 125 });
    expect(candies(0, 100)).toEqual({ pct: 0, candies: 0 });
    expect([candies(500, null), candies(500, 0), candies(500, undefined)]).toEqual([null, null, null]);
  });
});

describe('weekResult', () => {
  const plans = Object.fromEntries(GROUPS.map((g) => [g, 10_000])) as Record<GroupCode, number>;
  const kop = (o: Partial<Record<GroupCode, number>>) => ({ ...Object.fromEntries(GROUPS.map((g) => [g, 0])), ...o }) as Record<GroupCode, number>;

  test('больше конфет среди взявших порог', () => {
    const r = weekResult(kop({ СР1: 9_000, СР2: 12_000, СР3: 5_000 }), plans, 60);
    expect(r.winners).toEqual(['СР2']);
    expect(r.byGroup.СР3).toEqual({ pct: 50, candies: 50, passed: false });
    expect(r.byGroup.СР1).toEqual({ pct: 90, candies: 90, passed: true });
  });

  test('ничья по конфетам — решает точный процент', () => {
    expect(weekResult(kop({ СР1: 12_050, СР2: 12_090 }), plans, 60).winners).toEqual(['СР2']);
  });

  test('полная ничья — обе, в порядке GROUPS', () => {
    expect(weekResult(kop({ СР2: 12_000, СР1: 12_000 }), plans, 60).winners).toEqual(['СР1', 'СР2']);
  });

  test('никто не взял порог — победителя нет', () => {
    expect(weekResult(kop({ СР1: 12_000 }), plans, 200).winners).toEqual([]);
  });

  test('порог null = 0%; без плана — не участвует; нужна хотя бы 1 конфета', () => {
    const { СР1: _skip, ...noSr1 } = plans;
    const r = weekResult(kop({ СР1: 50_000 }), noSr1, null);
    expect(r.byGroup.СР1).toEqual({ pct: null, candies: 0, passed: false });
    expect(r.byGroup.СР2).toEqual({ pct: 0, candies: 0, passed: true });
    expect(r.winners).toEqual([]);
  });
});
