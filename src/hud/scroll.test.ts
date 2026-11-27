import { describe, expect, test } from 'vitest';
import { buildFacts } from '@/data/facts';
import { demoSnapshot } from '@/demo/demo';
import { scrollPage } from './scroll';

const s = demoSnapshot('middle');
const facts = buildFacts(s, '2026-12-10');

describe('scrollPage: свиток по кругу', () => {
  test('герои дня, топ-10 декабря, группа; группы — все шесть по кругу', () => {
    expect([0, 1, 2, 3, 4, 5, 8].map((n) => scrollPage(n, s, facts).kind)).toEqual(['heroes', 'top', 'group', 'heroes', 'top', 'group', 'group']);
    expect([2, 5, 8, 11, 14, 17, 20].map((n) => scrollPage(n, s, facts).group)).toEqual(['СР1', 'СР2', 'СР3', 'СР5', 'СР6', 'СР9', 'СР1']);
  });

  test('полные ФИО, не больше десяти строк, только с результатом (последних мест нет)', () => {
    for (const n of [0, 1, 2, 5]) {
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
