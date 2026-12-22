import { describe, expect, test } from 'vitest';
import { GROUPS } from '@/engine/types';
import { freeGround, H, K, LAMPS, P, TREE, W } from '../layout';
import { bowFront, curtainLine, finalSpots, isPerson, ovalFront, PEOPLE } from './picture';

describe('finalSpots: финальная картина', () => {
  const s = finalSpots();
  const people = PEOPLE.map((id) => s.people[id]);
  const mascots = GROUPS.map((g) => s.mascots[g]);
  const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

  test('семеро в ряд перед ёлкой, по центру: первые четверо в середине (спека 15.1)', () => {
    expect(PEOPLE).toEqual(['training', 'organizer', 'lead', 'sales', 'product', 'trainer', 'recruiter']);
    expect((people[0]!.x + people.at(-1)!.x) / 2).toBe(TREE.cx * K);
    for (let i = 1; i < people.length; i++) expect(people[i]!.x - people[i - 1]!.x).toBeGreaterThanOrEqual(140);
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

describe('curtainLine: поклон всех тринадцати, как в театре (спека 14.5, 15.1)', () => {
  const line = curtainLine();
  const all = [...GROUPS, ...PEOPLE].map((id) => ({ id, p: line[id] }));
  const byX = [...all].sort((a, b) => a.p.x - b.p.x);

  test('тринадцать разных мест: люди в ряд по центру ёлки, маскоты по краям полумесяцем; соседи не ближе 120', () => {
    expect(all).toHaveLength(13);
    expect(new Set(all.map((a) => `${a.p.x},${a.p.y}`)).size).toBe(13);
    expect((line[PEOPLE[0]!].x + line[PEOPLE.at(-1)!].x) / 2).toBe(TREE.cx * K);
    for (let i = 1; i < byX.length; i++) expect(byX[i]!.p.x - byX[i - 1]!.p.x).toBeGreaterThanOrEqual(120);
  });

  test('люди — семь средних, в своём порядке; левые группы слева, правые справа', () => {
    expect(byX.slice(3, 10).map((a) => a.id)).toEqual([...PEOPLE]);
    expect(byX.slice(0, 3).map((a) => a.id).sort()).toEqual(['СР1', 'СР2', 'СР6']);
    expect(byX.slice(10).map((a) => a.id).sort()).toEqual(['СР3', 'СР5', 'СР9']);
  });

  test('никто не стоит у фонаря: его свет ложится поверх персонажа (на персонажах свечения нет)', () => {
    const spots = finalSpots();
    for (const p of [...all.map((a) => a.p), ...Object.values(spots.mascots), ...Object.values(spots.people)]) {
      // свет фонаря — у середины фигуры: 60 точек кадра выше ног
      for (const [x, y] of LAMPS) expect(Math.hypot(p.x / K - x, p.y / K - 60 - y)).toBeGreaterThanOrEqual(50);
    }
  });

  test('никто не стоит на доме, скамейке, кусте — ни на месте, ни когда вышел на поклон или на овал', () => {
    // сама карта занятой земли: крыша и окно дома СР6, фонарь, скамейки — заняты; брусчатка — свободна
    for (const [x, y] of [[400, 624], [407, 755], [500, 760], [590, 800], [1200, 730], [1300, 640]] as const) expect(freeGround(P(x, y))).toBe(false);
    for (const [x, y] of [[480, 600], [836, 760], [600, 700], [1200, 660]] as const) expect(freeGround(P(x, y))).toBe(true);
    const spots = finalSpots();
    for (const { id, p } of all) {
      expect(freeGround(p, 18), `поклон ${id}`).toBe(true);
      expect(freeGround(bowFront(id), 18), `шаг на поклон ${id}`).toBe(true);
    }
    for (const id of PEOPLE) expect(freeGround(spots.people[id], 14), id).toBe(true);
    for (const g of GROUPS) {
      expect(freeGround(spots.mascots[g], 18), g).toBe(true);
      expect(freeGround(ovalFront(g), 18), `овал ${g}`).toBe(true);
    }
  });

  test('вся линия с запасом на фигуру — в кадре картины (наезд 1,15, экран 16:9)', () => {
    const half = W / 1.15 / 2;
    for (const { p } of all) expect(Math.abs(p.x - TREE.cx * K)).toBeLessThanOrEqual(half - 120);
  });

  test('люди в одну линию перед ёлкой, маскоты не ниже их; все внутри площади', () => {
    const y = line[PEOPLE[0]!].y;
    for (const id of PEOPLE) expect(line[id].y).toBe(y);
    expect(y).toBeGreaterThan(TREE.standY * K);
    for (const { p } of all) {
      expect(p.y).toBeLessThanOrEqual(y);
      expect(p.x).toBeGreaterThan(0);
      expect(p.x).toBeLessThan(W);
      expect(p.y).toBeLessThan(H - 80);
    }
  });
});

test('isPerson: люди — все семеро, маскоты — нет', () => {
  for (const id of PEOPLE) expect(isPerson(id)).toBe(true);
  for (const g of GROUPS) expect(isPerson(g)).toBe(false);
});
