import { describe, expect, it } from 'vitest';
import type { Snapshot } from '@/data/api';
import { RUB_HINT } from '@/engine/format';
import { type PaymentLogEntry, paymentLogLines, provisionalChanges, provisionalToday } from './payments';

const snapshot = {
  serverNow: '2026-11-12T10:00:00+03:00',
  provisional: [
    { date: '2026-11-12', group: 'СР1', count: 4 },
    { date: '2026-11-12', group: 'СР3', count: 2 },
    { date: '2026-11-11', group: 'СР2', count: 7 },
  ],
} as Snapshot;

const counts = { СР1: '4', СР2: '0', СР3: '2', СР5: '0', СР6: '0', СР9: '0' };
type Entered = Parameters<typeof provisionalChanges>[1];
const entered = (patch: Record<string, string> = {}, rub: Record<string, string> = {}): Entered =>
  Object.fromEntries(Object.entries({ ...counts, ...patch }).map(([g, count]) => [g, { count, rub: rub[g] ?? '' }])) as Entered;
const zero = { count: 0, kop: 0 };

describe('provisionalToday', () => {
  it('берёт только сегодняшние числа по серверу, остальным группам 0; рубли — из money за сегодня', () => {
    expect(provisionalToday(snapshot)).toEqual({ СР1: { count: 4, kop: 0 }, СР2: zero, СР3: { count: 2, kop: 0 }, СР5: zero, СР6: zero, СР9: zero });
    const withMoney = { ...snapshot, money: [{ date: '2026-11-12', group: 'СР1', kop: 1_250_000 }, { date: '2026-11-11', group: 'СР2', kop: 7 }] } as Snapshot;
    expect(provisionalToday(withMoney).СР1).toEqual({ count: 4, kop: 1_250_000 });
    expect(provisionalToday(withMoney).СР2).toEqual(zero);
  });
});

describe('provisionalChanges', () => {
  const current = provisionalToday(snapshot);

  it('отдаёт только изменённые группы числами', () => {
    expect(provisionalChanges(current, entered({ СР1: '9', СР9: '3' }))).toEqual({
      changes: [{ group: 'СР1', count: 9, kop: 0 }, { group: 'СР9', count: 3, kop: 0 }],
    });
  });

  it('provisionalChanges: число и рубли; пустые рубли = 0; без изменений — пропуск', () => {
    const cur = { ...current, СР1: { count: 1, kop: 100_000 } };
    expect(provisionalChanges(cur, entered({ СР1: '2' }, { СР1: '1500,50' }))).toEqual({ changes: [{ group: 'СР1', count: 2, kop: 150_050 }] });
    expect(provisionalChanges(cur, entered({ СР1: '1' }, { СР1: '1000' }))).toEqual({ changes: [] });
    expect(provisionalChanges(cur, entered({ СР1: '1' }, { СР1: '' }))).toEqual({ changes: [{ group: 'СР1', count: 1, kop: 0 }] });
  });

  it('0 оплат при рублях > 0 — ошибка', () => {
    expect(provisionalChanges(current, entered({ СР2: '0' }, { СР2: '5' }))).toEqual({ error: 'СР2: при 0 оплат сумма должна быть 0 ₽' });
  });

  it.each(['12.500', '1 500', 'abc', '-5'])('непонятные рубли %j — сохранить нельзя', (rub) => {
    expect(provisionalChanges(current, entered({ СР1: '5' }, { СР1: rub }))).toEqual({ error: `СР1: ${RUB_HINT}` });
  });

  it('рубли дня больше 1 млрд ₽ — ошибка', () => {
    expect(provisionalChanges(current, entered({}, { СР1: '1000000000,01' }))).toMatchObject({ error: expect.stringContaining('СР1') });
  });

  it('без изменений список пуст', () => {
    expect(provisionalChanges(current, entered())).toEqual({ changes: [] });
  });

  it.each(['', ' ', '-1', '2.5', 'abc', '10001', '1e2'])('значение %j отклоняется с названием группы', (bad) => {
    const result = provisionalChanges(current, entered({ СР5: bad }));
    expect(result).toMatchObject({ error: expect.stringContaining('СР5') });
  });

  it('пробелы вокруг числа не мешают', () => {
    expect(provisionalChanges(current, entered({ СР1: ' 5 ' }))).toEqual({ changes: [{ group: 'СР1', count: 5, kop: 0 }] });
  });
});

describe('paymentLogLines: журнал внесений за день', () => {
  const e = (id: number, at: string, group: PaymentLogEntry['group'], delta: number, source: string): PaymentLogEntry =>
    ({ id, at, date: at.slice(0, 10), group, delta, source });
  const log = [
    e(1, '2026-12-09T17:40:00+03:00', 'СР1', 3, 'admin'),
    e(2, '2026-12-10T09:05:12+03:00', 'СР2', 1, 'rg'),
    e(3, '2026-12-10T11:30:00+03:00', 'СР2', -1, 'rg'),
    e(4, '2026-12-10T12:00:59+03:00', 'СР5', 4, 'admin'),
    e(5, '2026-12-10T12:10:00+03:00', 'СР9', 2, 'import'),
  ];

  it('только этот день, новые сверху: время, группа, изменение и кто внёс', () => {
    expect(paymentLogLines(log, '2026-12-10')).toEqual([
      '12:10 · СР9 · +2 · другое',
      '12:00 · СР5 · +4 · координатор',
      '11:30 · СР2 · −1 · РГ',
      '09:05 · СР2 · +1 · РГ',
    ]);
  });

  it('за день ничего — пустой список', () => {
    expect(paymentLogLines(log, '2026-12-11')).toEqual([]);
  });

  it('paymentLogLines: сумма записи', () => {
    const m = (id: number, hhmm: string, delta: number, source: string, amount?: number): PaymentLogEntry =>
      ({ id, at: `2026-12-11T${hhmm}:00+03:00`, date: '2026-12-11', group: 'СР2', delta, source, ...(amount === undefined ? {} : { amount }) });
    expect(paymentLogLines([m(1, '09:05', 1, 'rg', 1_250_000), m(2, '09:06', -1, 'rg', -890_000), m(3, '09:07', 1, 'rg', 0), m(4, '09:08', 1, 'rg'), m(5, '09:09', 0, 'admin', -99_223)], '2026-12-11')).toEqual([
      '09:09 · СР2 · 0 · −992,23\u00a0₽ · координатор',
      '09:08 · СР2 · +1 · РГ',
      '09:07 · СР2 · +1 · РГ',
      '09:06 · СР2 · −1 · −8\u00a0900\u00a0₽ · РГ',
      '09:05 · СР2 · +1 · 12\u00a0500\u00a0₽ · РГ',
    ]);
  });
});
