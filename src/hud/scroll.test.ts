import { describe, expect, test } from 'vitest';
import { buildFacts } from '@/data/facts';
import { demoSnapshot } from '@/demo/demo';
import { scrollPage } from './scroll';

const s = demoSnapshot('middle');
const facts = buildFacts(s, '2026-12-10');

describe('scrollPage: свиток по кругу', () => {
  test('герои дня, топ-10 декабря, группа, «Игрушки в честь…»; группы — все шесть по кругу', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 7].map((n) => scrollPage(n, s, facts).kind)).toEqual(['heroes', 'top', 'group', 'named', 'heroes', 'top', 'group', 'named']);
    expect([2, 6, 10, 14, 18, 22, 26].map((n) => scrollPage(n, s, facts).group)).toEqual(['СР1', 'СР2', 'СР3', 'СР5', 'СР6', 'СР9', 'СР1']);
  });

  test('полные ФИО, не больше десяти строк, только с результатом (последних мест нет)', () => {
    for (const n of [0, 1, 2, 6]) {
      const p = scrollPage(n, s, facts);
      expect(p.rows.length).toBeLessThanOrEqual(10);
      expect(p.rows.every((r) => r.value > 0 && /^Тест СР\d-\d+$/.test(r.name))).toBe(true);
    }
  });

  test('заголовки: герои — за день воронки, топ — декабрь, группа — с маскотом', () => {
    expect(scrollPage(0, s, facts).title).toBe('Герои дня · 09.12');
    expect(scrollPage(1, s, facts).title).toBe('Топ-10 декабря');
    expect(scrollPage(2, s, facts).title).toBe('СР1 · Лев');
  });
});

describe('«Игрушки в честь…» (волна 2а)', () => {
  const named = s.purchases.filter((p) => p.shop === 'tree' && p.employeeId && !p.cancelledAt).sort((a, b) => b.id - a.id);

  test('именные игрушки: новые первыми, полные ФИО, название игрушки, не больше десяти', () => {
    const p = scrollPage(3, s, facts);
    expect(p.kind).toBe('named');
    expect(p.title).toBe('Игрушки в честь…');
    expect(p.rows.length).toBe(Math.min(10, named.length));
    const first = named[0]!;
    expect(p.rows[0]).toMatchObject({ place: 1, name: s.staff.find((e) => e.id === first.employeeId)!.name, group: first.group });
    expect(p.rows[0]!.unit.length).toBeGreaterThan(0);
  });

  test('уволенный остаётся на странице', () => {
    const first = named[0]!;
    const fired = { ...s, staff: s.staff.map((e) => (e.id === first.employeeId ? { ...e, fireDate: '2026-12-05' } : e)) };
    expect(scrollPage(3, fired, buildFacts(fired, '2026-12-10')).rows[0]!.name).toBe(s.staff.find((e) => e.id === first.employeeId)!.name);
  });

  test('именных нет — вместо страницы следующая', () => {
    const none = { ...s, purchases: s.purchases.map((p) => ({ ...p, employeeId: null })) };
    expect(scrollPage(3, none, buildFacts(none, '2026-12-10')).kind).toBe('heroes');
  });
});
