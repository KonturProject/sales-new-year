import { describe, expect, test } from 'vitest';
import type { SnowSettings } from '@/engine/snow';
import { formatRub } from '@/engine/format';
import { GROUPS } from '@/engine/types';
import { emptySnapshot } from '@/data/testkit';
import { resultsTable, startedWeeks } from './results';

const snow = (threshold: number | null, closed: SnowSettings['closed'] = {}): SnowSettings => ({
  plans: { '1': { 'СР1': 100_000, 'СР2': 100_000, 'СР5': 100_000 }, '2': {}, '3': {} }, threshold: { '1': threshold, '2': null, '3': null }, closed,
});
const snap = (date: string, threshold: number | null, money: { date: string; group: 'СР1' | 'СР2' | 'СР5'; kop: number }[], closed: SnowSettings['closed'] = {}) =>
  emptySnapshot(1, { serverNow: `${date}T16:40:00+03:00`, snow: snow(threshold, closed), money });

describe('resultsTable', () => {
  test('подведённая неделя — замороженные числа и победитель; ничья; порог не взял никто', () => {
    const frozen = { at: '2026-12-14T10:05:00+03:00', through: '2026-12-13', kop: { СР1: 70_000, СР2: 0, СР3: 0, СР5: 80_000, СР6: 0, СР9: 0 }, plans: { СР1: 100_000, СР2: 100_000, СР5: 100_000 }, threshold: 50 };
    const late = [{ date: '2026-12-08', group: 'СР1' as const, kop: 999_000 }];
    const t = resultsTable(snap('2026-12-15', 10, late, { '1': frozen }), 1);
    expect(t.rows[0]).toMatchObject({ fact: formatRub(70_000), pct: '70%', candies: '70', threshold: 'порог 50% — взят' });
    expect(t.leader).toBe('Победитель: СР5 · Йода');
    expect(resultsTable(snap('2026-12-15', 50, late, { '1': { ...frozen, kop: { ...frozen.kop, СР1: 80_000 } } }), 1).leader).toBe('Победители: СР1 · Лев, СР5 · Йода');
    expect(resultsTable(snap('2026-12-15', 50, late, { '1': { ...frozen, threshold: 90 } }), 1).leader).toBe('Порог не взял никто — без награждения');
  });

  test('строки в порядке групп, без плана — «—» во всех числах', () => {
    const t = resultsTable(snap('2026-12-10', 50, [{ date: '2026-12-08', group: 'СР1', kop: 60_000 }]), 1);
    expect(t.rows.map((r) => r.group)).toEqual([...GROUPS]);
    expect(t.rows[0]).toEqual({ group: 'СР1', title: 'СР1 · Лев', fact: formatRub(60_000), plan: formatRub(100_000), pct: '60%', candies: '60', threshold: 'порог 50% — взят' });
    const sr3 = t.rows.find((r) => r.group === 'СР3')!;
    expect([sr3.fact, sr3.plan, sr3.pct, sr3.candies, sr3.threshold]).toEqual(['—', '—', '—', '—', '—']);
    expect(t.rows.find((r) => r.group === 'СР2')!.threshold).toBe('порог 50% — не взят');
    expect(t.updated).toBe('Обновлено в 16:40');
  });

  test('пустой порог — 0%, взят у всех с планом', () => {
    const t = resultsTable(snap('2026-12-10', null, []), 1);
    expect(t.rows.find((r) => r.group === 'СР2')!.threshold).toBe('порог 0% — взят');
  });

  test('впереди: один, ничья — оба, никого — порог не взят', () => {
    const one = resultsTable(snap('2026-12-10', 50, [{ date: '2026-12-08', group: 'СР1', kop: 60_000 }, { date: '2026-12-08', group: 'СР5', kop: 70_000 }]), 1);
    expect(one.leader).toBe('Сейчас впереди: СР5 · Йода');
    const tie = resultsTable(snap('2026-12-14', 50, [{ date: '2026-12-08', group: 'СР1', kop: 70_000 }, { date: '2026-12-09', group: 'СР5', kop: 70_000 }]), 1);
    expect(tie.leader).toBe('Сейчас впереди: СР1 · Лев, СР5 · Йода');
    const none = resultsTable(snap('2026-12-10', 50, [{ date: '2026-12-08', group: 'СР1', kop: 10_000 }]), 1);
    expect(none.leader).toBe('Сейчас впереди: никого — порог пока не взят');
  });

  test('неделя не началась или подведена — без «впереди»', () => {
    expect(resultsTable(snap('2026-12-05', 50, []), 1).leader).toBeNull();
    expect(resultsTable(snap('2026-12-10', 50, []), 2).leader).toBeNull();
    expect(resultsTable(snap('2026-12-15', 50, [{ date: '2026-12-08', group: 'СР1', kop: 70_000 }], { '1': { at: 'x' } }), 1).leader).toBeNull();
  });
});

test('startedWeeks: только начавшиеся недели', () => {
  expect(startedWeeks('2026-12-05')).toEqual([]);
  expect(startedWeeks('2026-12-10')).toEqual([1]);
  expect(startedWeeks('2026-12-21')).toEqual([1, 2, 3]);
});
