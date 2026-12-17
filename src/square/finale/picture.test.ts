import { describe, expect, test } from 'vitest';
import { GROUPS } from '@/engine/types';
import { H, K, TREE, W } from '../layout';
import { finalSpots, PEOPLE } from './picture';

describe('finalSpots: финальная картина', () => {
  const s = finalSpots();
  const people = PEOPLE.map((id) => s.people[id]);
  const mascots = GROUPS.map((g) => s.mascots[g]);
  const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

  test('четверо в ряд перед ёлкой, по центру', () => {
    expect(PEOPLE).toEqual(['organizer', 'lead', 'sales', 'product']);
    const y = people[0]!.y;
    for (const p of people) {
      expect(p.y).toBe(y);
      expect(Math.abs(p.x - TREE.cx * K)).toBeLessThanOrEqual(300 * K);
    }
    for (let i = 1; i < people.length; i++) expect(people[i]!.x).toBeGreaterThan(people[i - 1]!.x);
    expect(y).toBeGreaterThan(TREE.standY * K);
  });

  test('маскоты — полукругом за людьми: между заборчиком и рядом людей, друг от друга не ближе 120', () => {
    const y = people[0]!.y;
    for (const m of mascots) {
      expect(m.y).toBeGreaterThanOrEqual(TREE.footY * K);
      expect(m.y).toBeLessThanOrEqual(y - 30);
    }
    for (let i = 0; i < mascots.length; i++) for (let j = i + 1; j < mascots.length; j++) expect(dist(mascots[i]!, mascots[j]!)).toBeGreaterThanOrEqual(120);
  });

  test('левые группы — слева от людей, правые — справа; до любого человека не ближе 100', () => {
    for (const g of ['СР1', 'СР2', 'СР6'] as const) expect(s.mascots[g].x).toBeLessThan(people[0]!.x);
    for (const g of ['СР3', 'СР5', 'СР9'] as const) expect(s.mascots[g].x).toBeGreaterThan(people.at(-1)!.x);
    for (const m of mascots) for (const p of people) expect(dist(m, p)).toBeGreaterThanOrEqual(100);
  });

  test('кадр картины: ёлка, маскоты и люди внутри площади', () => {
    for (const p of [...people, ...mascots]) {
      expect(p.x).toBeGreaterThan(0);
      expect(p.x).toBeLessThan(W);
      expect(p.y).toBeLessThan(H);
    }
  });
});
