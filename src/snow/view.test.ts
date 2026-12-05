import { describe, expect, test } from 'vitest';
import type { SnowSettings } from '@/engine/snow';
import { GROUPS } from '@/engine/types';
import { emptySnapshot } from '@/data/testkit';
import { finalView, gladeView, snowFeed } from './view';

const snow = (over: Partial<SnowSettings> = {}): SnowSettings => ({
  plans: { '1': { 'СР1': 100_000, 'СР3': 100_000 }, '2': {}, '3': {} }, threshold: { '1': null, '2': null, '3': null }, closed: {}, ...over,
});
const at = (date: string, over: Parameters<typeof emptySnapshot>[1] = {}) =>
  emptySnapshot(1, { serverNow: `${date}T10:00:00+03:00`, snow: snow(), money: [{ date: '2026-12-08', group: 'СР1', kop: 50_000 }], ...over });

describe('gladeView', () => {
  test('до игры — все пустые, заголовок про старт', () => {
    const v = gladeView(at('2026-12-05'), null);
    expect([v.week, v.phase, v.header]).toEqual([1, 'before', 'Игра начнётся 07.12']);
    expect(v.groups.every((g) => g.candies === 0 && g.stage === 0)).toBe(true);
  });

  test('неделя идёт: конфеты, мешок, нет плана — null, шесть групп по порядку', () => {
    const v = gladeView(at('2026-12-10'), 'СР3');
    expect([v.week, v.phase, v.header]).toEqual([1, 'running', 'Неделя 1 · 07.12–13.12']);
    expect(v.groups.map((g) => g.group)).toEqual([...GROUPS]);
    const [sr1, sr2, sr3] = v.groups;
    expect(sr1).toEqual({ group: 'СР1', title: 'СР1 · Лев', short: 'СР1', candies: 50, stage: 2, own: false });
    expect([sr2!.candies, sr2!.stage]).toEqual([null, 0]);
    expect([sr3!.candies, sr3!.stage, sr3!.own]).toEqual([0, 0, true]);
    expect(v.groups.filter((g) => g.own).map((g) => g.group)).toEqual(['СР3']);
  });

  test('понедельник без итога — неделя ждёт, конфеты прошлой недели', () => {
    const v = gladeView(at('2026-12-14'), null);
    expect([v.week, v.phase, v.header]).toEqual([1, 'awaiting', 'Неделя 1 · ждём итоги']);
    expect(v.groups[0]!.candies).toBe(50);
    expect(gladeView(at('2026-12-14', { snow: snow({ closed: { '1': { at: 'x' } } }) }), null).header).toBe('Неделя 2 · 14.12–20.12');
  });

  test('игра окончена — все пустые', () => {
    const v = gladeView(at('2026-12-29', { snow: snow({ closed: { '1': 1, '2': 1, '3': 1 } }) }), null);
    expect([v.week, v.phase, v.header]).toEqual([3, 'over', 'Игра окончена — спасибо!']);
    expect(v.groups.every((g) => g.candies === 0 && g.stage === 0)).toBe(true);
  });

  test('снимок без полей Снегурочек — неделя по дате, без планов', () => {
    const v = gladeView(emptySnapshot(1), null);
    expect([v.week, v.phase]).toEqual([1, 'running']);
    expect(v.groups.every((g) => g.candies === null)).toBe(true);
  });
});

test('snowFeed: рубли, планы недели и платёжки РГ из снимка', () => {
  const entries = [{ group: 'СР1' as const, at: '2026-12-10T09:00:00', kop: 100 }];
  const f = snowFeed(at('2026-12-10', { paymentEntries: entries }), 1);
  expect(f).toEqual({ money: [{ date: '2026-12-08', group: 'СР1', kop: 50_000 }], plans: { 'СР1': 100_000, 'СР3': 100_000 }, entries });
  expect(snowFeed(emptySnapshot(1), 2)).toEqual({ money: [], plans: {}, entries: [] });
});

describe('finalView — финал подведённой недели', () => {
  const closed1 = { at: '2026-12-14T10:05:00+03:00', through: '2026-12-13', kop: { СР1: 70_000, СР2: 0, СР3: 90_000, СР5: 0, СР6: 0, СР9: 0 }, plans: { СР1: 100_000, СР3: 100_000 }, threshold: 50 };
  const with1 = (c: unknown, money = [{ date: '2026-12-08', group: 'СР1' as const, kop: 900_000 }]) => at('2026-12-15', { snow: snow({ closed: { '1': c } }), money });

  test('мешки и победитель — из замороженных чисел, поздние рубли не в счёт', () => {
    const f = finalView(with1(closed1), 1, 'СР1')!;
    expect([f.week, f.header, f.winners, f.title]).toEqual([1, 'Итоги недели 1', ['СР3'], 'Главная Снегурочка недели — Гринч!']);
    expect(f.groups.map((g) => g.candies)).toEqual([70, null, 90, null, null, null]);
    expect(f.groups[0]).toMatchObject({ group: 'СР1', title: 'СР1 · Лев', stage: 3, own: true });
  });

  test('ничья — оба в надписи; порог не взял никто — без надписи; не подведена или данные битые — null', () => {
    expect(finalView(with1({ ...closed1, kop: { ...closed1.kop, СР1: 90_000 } }), 1, null)!.title).toBe('Главная Снегурочка недели — Лев и Гринч!');
    expect(finalView(with1({ ...closed1, threshold: 95 }), 1, null)).toMatchObject({ winners: [], title: null });
    expect(finalView(at('2026-12-15'), 1, null)).toBeNull();
    expect(finalView(with1({ at: 'x' }), 1, null)).toBeNull();
  });
});
