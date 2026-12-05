import { describe, expect, test } from 'vitest';
import type { SnowSettings } from '@/engine/snow';
import { GROUPS } from '@/engine/types';
import { emptySnapshot } from '@/data/testkit';
import { gladeView, snowFeed } from './view';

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
