import { expect, test } from 'vitest';
import type { GroupCode } from '../../engine/types';
import { GROUPS } from '../../engine/types';
import { LINES, type LineRole, type LineTrigger } from './lines';
import { pickLine, RECENT, thresholdOf } from './pick';

const facts = (group: GroupCode, candies: number | null, own = false) => ({ group, own, candies });
/** Все реплики, которые pickLine может выдать при данных фактах: перебор rnd по сетке. */
const reach = (t: LineTrigger, r: LineRole, f: ReturnType<typeof facts>, recent: number[] = []) => {
  const ids = new Set<number>();
  for (let i = 0; i < 200; i++) {
    const l = pickLine(t, r, f, recent, () => i / 200);
    if (l) ids.add(l.id);
  }
  return [...ids].sort((a, b) => a - b);
};
const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

test('pickLine: 90 % — только когда у группы правда 90 и больше; у СР6 ещё своя № 60', () => {
  expect(pickLine('near', 'self', facts('СР1', 89), [], () => 0)).toBeNull();
  expect(reach('near', 'self', facts('СР1', 90))).toEqual(range(21, 26));
  expect(reach('near', 'self', facts('СР6', 95))).toEqual([...range(21, 26), 60]);
});

test('pickLine: 100 % и 150 % — только при этом проценте; у своих групп свои реплики', () => {
  expect(pickLine('plan', 'self', facts('СР2', 99), [], () => 0)).toBeNull();
  expect(reach('plan', 'self', facts('СР2', 100))).toEqual([...range(27, 32), 52]);
  expect(pickLine('over', 'self', facts('СР3', 149), [], () => 0)).toBeNull();
  expect(reach('over', 'self', facts('СР3', 150))).toEqual([...range(33, 38), 55]);
});

test('pickLine: план недели не задан — ни одной реплики про процент, в тишине нет № 40 и № 44', () => {
  for (const g of GROUPS) {
    for (const t of ['near', 'plan', 'over'] as const) expect(pickLine(t, 'self', facts(g, null), [], () => 0.5)).toBeNull();
    const q = reach('quiet', 'any', facts(g, null));
    expect(q).not.toContain(40);
    expect(q).not.toContain(44);
  }
});

test('pickLine: № 44 — только при пустом мешке, № 40 — только меньше половины плана', () => {
  expect(reach('quiet', 'any', facts('СР5', 0))).toEqual(expect.arrayContaining([40, 44]));
  expect(reach('quiet', 'any', facts('СР5', 1))).toContain(40);
  expect(reach('quiet', 'any', facts('СР5', 1))).not.toContain(44);
  expect(reach('quiet', 'any', facts('СР5', 49))).toContain(40);
  expect(reach('quiet', 'any', facts('СР5', 50))).not.toContain(40);
});

test('pickLine: «Спасибо, команда!» и «Это наша оплата!» — только в кабинете своей группы', () => {
  expect(reach('charge', 'self', facts('СР1', 10, true))).toEqual(expect.arrayContaining([14, 15]));
  expect(reach('charge', 'self', facts('СР1', 10, false))).not.toEqual(expect.arrayContaining([14]));
  expect(reach('charge', 'self', facts('СР1', 10, false))).not.toContain(15);
});

test('pickLine: реплики в характере — только своей Снегурочке, по своему поводу', () => {
  for (const g of GROUPS) {
    for (const t of ['greet', 'charge', 'near', 'plan', 'over', 'quiet'] as const) {
      for (const r of ['opener', 'reply', 'self', 'neighbor', 'any'] as const) {
        for (const id of reach(t, r, facts(g, 200, true))) {
          const l = LINES[id - 1];
          if (l.group) expect(l.group, `${g} ${t} ${r} № ${id}`).toBe(g);
          expect(l.triggers).toContain(t);
        }
      }
    }
  }
  expect(reach('charge', 'self', facts('СР1', 10))).toContain(47);
  expect(reach('charge', 'self', facts('СР2', 10))).not.toContain(47);
  expect(reach('greet', 'opener', facts('СР1', 10))).toContain(48);
  expect(reach('greet', 'reply', facts('СР1', 10))).toContain(48);
  expect(reach('quiet', 'any', facts('СР1', 10))).toContain(48);
  expect(reach('charge', 'neighbor', facts('СР1', 10))).toEqual(range(16, 20));
});

test('pickLine: последние 10 не повторяются; все подходящие недавно звучали — null', () => {
  expect(RECENT).toBe(10);
  const recent = [10, 11, 12, 13, 47, 1, 2, 3, 27, 39];
  for (let i = 0; i < 64; i++) {
    const l = pickLine('charge', 'self', facts('СР1', 10), recent, () => i / 64);
    expect(l === null || !recent.includes(l.id)).toBe(true);
  }
  expect(pickLine('charge', 'self', facts('СР1', 10), [10, 11, 12, 13, 47], () => 0)).toBeNull();
  expect(pickLine('greet', 'opener', facts('СР2', 10), [1, 2, 3, 4], () => 0.3)).toBeNull();
});

test('pickLine: rnd около 1 не выходит за список', () => {
  expect(pickLine('quiet', 'any', facts('СР9', 70), [], () => 0.999999)).not.toBeNull();
});

test('thresholdOf: наибольший пересечённый порог 150 / 100 / 90', () => {
  expect(thresholdOf(80, 95)).toBe('near');
  expect(thresholdOf(95, 120)).toBe('plan');
  expect(thresholdOf(80, 160)).toBe('over');
  expect(thresholdOf(89, 90)).toBe('near');
  expect(thresholdOf(149, 150)).toBe('over');
  expect(thresholdOf(100, 120)).toBeNull();
  expect(thresholdOf(0, 0)).toBeNull();
  expect(thresholdOf(120, 95)).toBeNull();
});
