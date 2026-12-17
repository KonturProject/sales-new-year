import { describe, expect, test } from 'vitest';
import type { Snapshot } from '@/data/api';
import { emptySnapshot } from '@/data/testkit';
import { buy, fillAll, person } from '@/engine/testkit';
import type { GroupCode } from '@/engine/types';
import { diff, viewOf } from './events';

const at = (day: string, hhmm: string) => `${day}T${hhmm}:00+03:00`;
/** Четверг 10.12: на ёлке 10 игрушек, купленных 02.12; платёжек сегодня не было. */
const base = (over: Partial<Snapshot> = {}) => emptySnapshot(1, { serverNow: at('2026-12-10', '09:00'), purchases: fillAll(10), ...over });
const kinds = (events: { kind: string }[]) => events.map((e) => e.kind);
const none = { purchaseId: null };

describe('diff: часы при том же снимке', () => {
  test('12:00 после двух часов тишины — одна кража', () => {
    const s = base();
    const events = diff(viewOf(s, at('2026-12-10', '11:59')), viewOf(s, at('2026-12-10', '12:00')), none);
    expect(kinds(events)).toEqual(['grinchSteal']);
  });

  test('18:00 — всё возвращается само, героя нет', () => {
    const s = base();
    expect(diff(viewOf(s, at('2026-12-10', '17:59')), viewOf(s, at('2026-12-10', '18:00')), none)).toEqual([{ kind: 'grinchReturn', hero: null }]);
  });

  test('тик без перехода — пусто; две одинаковые выборки — пусто', () => {
    const s = base();
    expect(diff(viewOf(s, at('2026-12-10', '12:10')), viewOf(s, at('2026-12-10', '12:20')), none)).toEqual([]);
    const v = viewOf(s, at('2026-12-10', '13:00'));
    expect(diff(v, viewOf(s, at('2026-12-10', '13:00')), none)).toEqual([]);
  });

  test('смена дня — базовая линия, событий нет', () => {
    const s = base();
    expect(diff(viewOf(s, at('2026-12-10', '23:59')), viewOf({ ...s, version: 2, serverNow: at('2026-12-11', '00:00') }, at('2026-12-11', '00:00')), none)).toEqual([]);
  });
});

describe('diff: первый снимок и пропущенные покупки', () => {
  const today = (id: number, over = {}) => buy(id, 'СР2', 101, null, { shop: 'gift', date: '2026-12-10', at: at('2026-12-10', `1${id % 10}:00`), ...over });

  test('без прошлого снимка и без памяти экрана — ничего', () => {
    expect(diff(null, viewOf(base(), at('2026-12-10', '12:00')), none)).toEqual([]);
  });

  test('экран помнит №7: доигрываются сегодняшние 8..12', () => {
    const s = base({ purchases: [...fillAll(4), ...[5, 6, 7, 8, 9, 10, 11, 12].map((id) => today(id))] });
    const events = diff(null, viewOf(s, at('2026-12-10', '19:30')), { purchaseId: 7 });
    expect(events.map((e) => (e.kind === 'purchase' ? e.purchase.id : null))).toEqual([8, 9, 10, 11, 12]);
  });

  test('вчерашние покупки не доигрываются', () => {
    const s = base({ purchases: [buy(4, 'СР2', 101, null, { shop: 'gift', date: '2026-12-09', at: at('2026-12-09', '15:00') })] });
    expect(diff(null, viewOf(s, at('2026-12-10', '09:30')), { purchaseId: 3 })).toEqual([]);
  });
});

describe('diff: новый снимок', () => {
  const prov = (group: GroupCode, count: number, date = '2026-12-10') => ({ date, group, count });

  test('новая покупка игрушки — событие с местом на ёлке; отменённая — не событие', () => {
    const s = base();
    const toy = buy(11, 'СР3', 1, 11, { date: '2026-12-10', at: at('2026-12-10', '10:20') });
    const cancelled = buy(12, 'СР3', 101, null, { shop: 'gift', date: '2026-12-10', at: at('2026-12-10', '10:21'), cancelledAt: at('2026-12-10', '10:25') });
    const next = { ...s, version: 2, purchases: [...s.purchases, toy, cancelled] };
    expect(diff(viewOf(s, at('2026-12-10', '10:30')), viewOf(next, at('2026-12-10', '10:30')), none)).toEqual([{ kind: 'purchase', purchase: toy, slot: 11 }]);
  });

  test('рост предварительного числа на 2 — одна платёжка с added: 2', () => {
    const s = base({ provisional: [prov('СР1', 3)] });
    const next = { ...s, version: 2, provisional: [prov('СР1', 5)], lastPaymentAt: at('2026-12-10', '10:40') };
    expect(diff(viewOf(s, at('2026-12-10', '10:40')), viewOf(next, at('2026-12-10', '10:40')), none)).toEqual([{ kind: 'payment', group: 'СР1', added: 2 }]);
  });

  test('утренний импорт оплат за вчера — платёжек нет', () => {
    const s = base({ provisional: [prov('СР1', 4, '2026-12-09')], paymentsImportedThrough: '2026-12-08' });
    const next = {
      ...s, version: 2, provisional: [], paymentsImportedThrough: '2026-12-09',
      payments: [1, 2, 3, 4, 5].map((n) => ({ date: '2026-12-09', group: 'СР1' as const, author: 'Тест Один', invoice: `I${n}` })),
    };
    expect(kinds(diff(viewOf(s, at('2026-12-10', '11:40')), viewOf(next, at('2026-12-10', '11:40')), none))).not.toContain('payment');
  });

  test('выходной: платёжка — событие есть, Гринча нет', () => {
    const s = base({ provisional: [prov('СР5', 1, '2026-12-12')] });
    const next = { ...s, version: 2, provisional: [prov('СР5', 2, '2026-12-12')], lastPaymentAt: at('2026-12-12', '14:00') };
    expect(diff(viewOf(s, at('2026-12-12', '13:59')), viewOf(next, at('2026-12-12', '14:00')), none)).toEqual([{ kind: 'payment', group: 'СР5', added: 1 }]);
  });

  test('платёжка после кражи — Гринч возвращает, герой — группа платёжки', () => {
    const s = base();
    const next = { ...s, version: 2, provisional: [prov('СР6', 1)], lastPaymentAt: at('2026-12-10', '12:30') };
    const events = diff(viewOf(s, at('2026-12-10', '12:30')), viewOf(next, at('2026-12-10', '12:30')), none);
    expect(events).toEqual([{ kind: 'payment', group: 'СР6', added: 1 }, { kind: 'grinchReturn', hero: 'СР6' }]);
  });

  test('финал и команда экрану', () => {
    const s = base();
    const next = { ...s, version: 2, finale: { cutoff: '2026-12-09', at: at('2026-12-10', '13:00') }, commands: [{ id: 3, at: at('2026-12-10', '13:00'), kind: 'salute' as const, group: null }] };
    expect(diff(viewOf(s, at('2026-12-10', '13:00')), viewOf(next, at('2026-12-10', '13:00')), none))
      .toEqual([{ kind: 'finale' }, { kind: 'command', command: 'salute', group: null }]);
  });

  test('финал после кражи: возврата Гринча отдельной сценой нет — он мирится в церемонии', () => {
    const s = base();
    const prev = viewOf(s, at('2026-12-10', '13:00'));
    expect(prev.grinch.stolen.length).toBe(1);
    const next = { ...s, version: 2, finale: { cutoff: '2026-12-09', at: at('2026-12-10', '13:00') } };
    expect(kinds(diff(prev, viewOf(next, at('2026-12-10', '13:00')), none))).toEqual(['finale']);
  });

  test('финал решает последнюю неделю: сцены гирлянды недели нет — гирлянда загорается в церемонии', () => {
    const staff = [person({ id: 'a', name: 'Тест Один', group: 'СР9', paymentPlan: 11 })];
    const s = base({
      serverNow: at('2026-12-30', '12:00'), staff, paymentsImportedThrough: '2026-12-29', lastPaymentAt: at('2026-12-30', '12:00'),
      payments: [{ date: '2026-12-28', group: 'СР9', author: 'Тест Один', invoice: 'I1' }],
    });
    const prev = viewOf(s, at('2026-12-30', '13:00'));
    expect(prev.facts.weeks.at(-1)!.decided).toBe(false);
    const next = viewOf({ ...s, version: 2, finale: { cutoff: '2026-12-29', at: at('2026-12-30', '13:00') } }, at('2026-12-30', '13:00'));
    expect(next.facts.weeks.at(-1)!.decided).toBe(true);
    expect(kinds(diff(prev, next, none))).toEqual(['finale']);
  });

  test('финал отменили днём: краж задним числом нет — Гринч просто снова по часам', () => {
    const s = base({ finale: { cutoff: '2026-12-09', at: at('2026-12-10', '13:00') } });
    const next = { ...s, version: 2, finale: null };
    expect(diff(viewOf(s, at('2026-12-10', '16:00')), viewOf(next, at('2026-12-10', '16:00')), none)).toEqual([]);
  });

  test('неделю подвели в том же снимке, где Гринч гасит её гирлянду, — сначала гирлянда загорается, потом гаснет', () => {
    // понедельник 07.12, 14:30: две пакости уже были; днём загрузили файл за пятницу 04.12 — неделя 1 подведена
    const staff = [person({ id: 'a', name: 'Тест Один', group: 'СР9', paymentPlan: 11 })];
    const s = base({ serverNow: at('2026-12-07', '14:30'), staff, paymentsImportedThrough: '2026-12-03', payments: [{ date: '2026-12-02', group: 'СР9', author: 'Тест Один', invoice: 'I1' }] });
    const next = { ...s, version: 2, paymentsImportedThrough: '2026-12-04' };
    const k = kinds(diff(viewOf(s, at('2026-12-07', '14:30')), viewOf(next, at('2026-12-07', '14:30')), none));
    expect(k).toContain('week');
    expect(k).toContain('grinchGarland');
    expect(k.indexOf('week')).toBeLessThan(k.indexOf('grinchGarland'));
  });

  test('заполнился ярус — событие яруса', () => {
    const s = base({ purchases: fillAll(19) });
    const last = buy(20, 'СР1', 1, 20, { date: '2026-12-10', at: at('2026-12-10', '09:40') });
    const next = { ...s, version: 2, purchases: [...s.purchases, last] };
    expect(kinds(diff(viewOf(s, at('2026-12-10', '09:45')), viewOf(next, at('2026-12-10', '09:45')), none))).toEqual(['purchase', 'tier']);
  });
});
