import { describe, expect, test } from 'vitest';
import { candies, closedResult, finalKey, gladeWeek, pendingFinal, readClosed, sackStage, snowCardWeek, snowEvents, snowWeekOf, weekCandies, weekKop, weekResult, type ClosedWeek, type MoneyDay, type SnowFeed } from './snow';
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

describe('поляна', () => {
  const closed = (...ns: (1 | 2 | 3)[]) => Object.fromEntries(ns.map((n) => [String(n), { at: 'x' }]));
  const at = (date: string, c: ReturnType<typeof closed> = {}) => { const r = gladeWeek(date, c); return [r.week.n, r.phase]; };

  test('gladeWeek: до игры, идёт, ждёт итога, окончена', () => {
    expect(['2026-12-05', '2026-12-10', '2026-12-13', '2026-12-14'].map((x) => at(x))).toEqual([[1, 'before'], [1, 'running'], [1, 'running'], [1, 'awaiting']]);
    expect(at('2026-12-14', closed(1))).toEqual([2, 'running']);
    expect(at('2026-12-28', closed(1, 2))).toEqual([3, 'awaiting']);
    expect(at('2026-12-28', closed(1, 2, 3))).toEqual([3, 'over']);
    expect(at('2026-12-30', closed(1, 2, 3))).toEqual([3, 'over']);
    expect(at('2026-12-22', closed(2))).toEqual([1, 'awaiting']);
  });

  test('weekCandies: план есть — ⌊%⌋, плана нет или 0 — null, вне недели не в счёт', () => {
    const r = weekCandies([d('2026-12-07', 'СР1', 50_000), d('2026-12-06', 'СР1', 999), d('2026-12-08', 'СР2', 70_000)], { 'СР1': 100_000, 'СР3': 0 }, 1);
    expect([r['СР1'], r['СР2'], r['СР3']]).toEqual([50, null, null]);
    expect(Object.keys(r)).toEqual([...GROUPS]);
  });

  test('sackStage: границы мокапа', () => {
    expect([null, 0, 1, 29, 30, 69, 70, 99, 100, 500].map(sackStage)).toEqual([0, 0, 1, 1, 2, 2, 3, 3, 4, 4]);
  });

  const feed = (money: MoneyDay[], entries: SnowFeed['entries'] = [], plans: SnowFeed['plans'] = { 'СР1': 100_000 }): SnowFeed => ({ money, plans, entries });
  const e = (at: string, kop: number, group: GroupCode = 'СР1') => ({ group, at, kop });

  test('snowEvents: платёжка РГ — праздник', () => {
    const prev = feed([d('2026-12-07', 'СР1', 0)]);
    const next = feed([d('2026-12-07', 'СР1', 50_000)], [e('2026-12-07T10:05:00', 50_000)]);
    expect(snowEvents(prev, next, 1)).toEqual([{ group: 'СР1', from: 0, to: 50 }]);
  });

  test('snowEvents: без праздника — первая загрузка, правка координатора, файл, снятие, мало для конфеты, чужая неделя', () => {
    const one = [e('2026-12-07T10:05:00', 50_000)];
    expect(snowEvents(null, feed([d('2026-12-07', 'СР1', 50_000)], one), 1)).toEqual([]);
    expect(snowEvents(feed([d('2026-12-07', 'СР1', 0)]), feed([d('2026-12-07', 'СР1', 80_000)]), 1)).toEqual([]);
    expect(snowEvents(feed([d('2026-12-07', 'СР1', 50_000)], one), feed([d('2026-12-07', 'СР1', 0)]), 1)).toEqual([]);
    expect(snowEvents(feed([d('2026-12-07', 'СР1', 50_000)], one), feed([d('2026-12-07', 'СР1', 50_100)], [...one, e('2026-12-07T11:00:00', 100)]), 1)).toEqual([]);
    expect(snowEvents(feed([d('2026-12-14', 'СР1', 0)]), feed([d('2026-12-14', 'СР1', 50_000)], [e('2026-12-14T10:00:00', 50_000)]), 1)).toEqual([]);
    expect(snowEvents(feed([d('2026-12-07', 'СР1', 50_000)], one), feed([d('2026-12-07', 'СР1', 50_000)], one), 1)).toEqual([]);
    const twice = snowEvents(feed([d('2026-12-07', 'СР1', 50_000)], one), feed([d('2026-12-07', 'СР1', 100_000)], [...one, ...one]), 1);
    expect(twice).toEqual([{ group: 'СР1', from: 50, to: 100 }]);
  });

  test('snowEvents: план сменился между снимками без новых платёжек — молча', () => {
    const m = [d('2026-12-07', 'СР1', 50_000)];
    expect(snowEvents(feed(m, [], { 'СР1': 100_000 }), feed(m, [], { 'СР1': 50_000 }), 1)).toEqual([]);
  });

  test('snowEvents: группы в порядке GROUPS, чужие платёжки не будят соседа', () => {
    const plans = { 'СР1': 100_000, 'СР9': 100_000, 'СР2': 100_000 };
    const prev = feed([], [], plans);
    const next = feed([d('2026-12-07', 'СР9', 10_000), d('2026-12-07', 'СР1', 20_000), d('2026-12-07', 'СР2', 5_000)], [e('2026-12-07T10:00:00', 10_000, 'СР9'), e('2026-12-07T10:01:00', 20_000, 'СР1')], plans);
    expect(snowEvents(prev, next, 1)).toEqual([{ group: 'СР1', from: 0, to: 20 }, { group: 'СР9', from: 0, to: 10 }]);
  });
});

describe('замороженная неделя и финал (часть 3)', () => {
  const kop0 = Object.fromEntries(GROUPS.map((g) => [g, 0])) as Record<GroupCode, number>;
  const week1: ClosedWeek = { at: '2026-12-14T07:05:00.000Z', through: '2026-12-13', kop: { ...kop0, СР1: 700_000, СР9: 1_500_000 }, plans: { СР1: 1_000_000, СР9: 2_000_000 }, threshold: 50 };

  test('readClosed: сырое значение с сервера — неделя или null', () => {
    expect(readClosed({ 1: week1 }, 1)).toEqual(week1);
    expect(readClosed({ 1: { ...week1, through: null } }, 1)?.through).toBeNull();
    expect(readClosed({ 1: { ...week1, kop: { СР1: 5 } } }, 1)?.kop).toEqual({ ...kop0, СР1: 5 });
    expect(readClosed({}, 1)).toBeNull();
    expect(readClosed({ 1: week1 }, 2)).toBeNull();
    for (const bad of [null, 5, { ...week1, kop: [] }, { ...week1, kop: { СР1: -1 } }, { ...week1, at: 1 }, { ...week1, threshold: '50' }, { ...week1, plans: { СР1: 1.5 } }]) {
      expect(readClosed({ 1: bad }, 1), JSON.stringify(bad)).toBeNull();
    }
  });

  test('closedResult: победитель из замороженных чисел', () => {
    const r = closedResult(week1);
    expect(r.winners).toEqual(['СР9']);
    expect([r.byGroup.СР1.candies, r.byGroup.СР9.candies]).toEqual([70, 75]);
  });

  test('pendingFinal: самая ранняя закрытая неделя, чей финал этот браузер ещё не видел; переподвели — снова', () => {
    const week2 = { ...week1, at: '2026-12-21T07:00:00.000Z' };
    expect(pendingFinal({}, new Set())).toBeNull();
    expect(pendingFinal({ 1: week1 }, new Set())).toBe(1);
    expect(finalKey(1, week1)).toBe('1@2026-12-14T07:05:00.000Z');
    expect(pendingFinal({ 1: week1, 2: week2 }, new Set([finalKey(1, week1)]))).toBe(2);
    expect(pendingFinal({ 1: week1, 2: week2 }, new Set([finalKey(1, week1), finalKey(2, week2)]))).toBeNull();
    expect(pendingFinal({ 1: { ...week1, at: '2026-12-14T09:00:00.000Z' } }, new Set([finalKey(1, week1)]))).toBe(1);
    expect(pendingFinal({ 1: { x: 1 } }, new Set())).toBeNull();
  });
});
