import { expect, test } from 'vitest';
import type { GroupCode } from '@/engine/types';
import { enqueue, nextShot, NO_CLOSEUPS, syncWaiting, type Closeups, type Shot } from './closeup';

const shot = (group: GroupCode, from: number, to: number): Shot => ({ group, from, to });
const groups = (q: Closeups) => q.waiting.map((s) => s.group);
const counts = (c: Partial<Record<GroupCode, number | null>>) =>
  ({ СР1: 0, СР2: 0, СР3: 0, СР5: 0, СР6: 0, СР9: 0, ...c }) as Record<GroupCode, number | null>;

test('одна запись на группу: второе событие ждущей меняет to, from прежний', () => {
  const q: Closeups = { current: shot('СР1', 0, 2), waiting: [shot('СР2', 3, 5)] };
  const r = enqueue(q, shot('СР2', 5, 8), null);
  expect(r.q.waiting).toEqual([shot('СР2', 3, 8)]);
  expect(r.hurry).toBe(false);
  expect(q.waiting).toEqual([shot('СР2', 3, 5)]);
});

test('событие текущей группы продлевает её', () => {
  const r = enqueue({ current: shot('СР1', 0, 4), waiting: [] }, shot('СР1', 4, 9), 'СР1');
  expect(r.q.current).toEqual(shot('СР1', 0, 9));
  expect(r.q.waiting).toEqual([]);
  expect(r.hurry).toBe(false);
});

test('кабинет: своя сразу за текущим, чужой текущий — hurry', () => {
  const q: Closeups = { current: shot('СР2', 0, 3), waiting: [shot('СР5', 1, 2), shot('СР9', 4, 6)] };
  const r = enqueue(q, shot('СР3', 7, 9), 'СР3');
  expect(groups(r.q)).toEqual(['СР3', 'СР5', 'СР9']);
  expect(r.q.waiting[0]).toEqual(shot('СР3', 7, 9));
  expect(r.hurry).toBe(true);
});

test('кабинет: своя, текущего нет — первой, без hurry', () => {
  const r = enqueue({ current: null, waiting: [shot('СР5', 1, 2)] }, shot('СР3', 0, 1), 'СР3');
  expect(groups(r.q)).toEqual(['СР3', 'СР5']);
  expect(r.hurry).toBe(false);
});

test('кабинет: своя уже ждёт — встаёт первой, to обновлён, from прежний', () => {
  const q: Closeups = { current: shot('СР2', 0, 3), waiting: [shot('СР5', 1, 2), shot('СР3', 4, 6)] };
  const r = enqueue(q, shot('СР3', 6, 11), 'СР3');
  expect(r.q.waiting).toEqual([shot('СР3', 4, 11), shot('СР5', 1, 2)]);
  expect(r.hurry).toBe(true);
});

test('кабинет: чужое событие встаёт в конец', () => {
  const r = enqueue({ current: shot('СР3', 0, 3), waiting: [shot('СР5', 1, 2)] }, shot('СР9', 0, 4), 'СР3');
  expect(groups(r.q)).toEqual(['СР5', 'СР9']);
  expect(r.hurry).toBe(false);
});

test('руководство: порядок прихода, hurry никогда', () => {
  let q = NO_CLOSEUPS;
  for (const g of ['СР5', 'СР2', 'СР9'] as GroupCode[]) {
    const r = enqueue(q, shot(g, 0, 3), null);
    expect(r.hurry).toBe(false);
    q = r.q;
  }
  expect(groups(q)).toEqual(['СР5', 'СР2', 'СР9']);
  expect(q.current).toBeNull();
});

test('nextShot: первый ждущий — текущий; пусто — current null', () => {
  const q = nextShot({ current: shot('СР1', 0, 2), waiting: [shot('СР5', 1, 2), shot('СР9', 0, 4)] });
  expect(q.current).toEqual(shot('СР5', 1, 2));
  expect(groups(q)).toEqual(['СР9']);
  expect(nextShot({ current: shot('СР1', 0, 2), waiting: [] })).toEqual(NO_CLOSEUPS);
});

test('syncWaiting: уменьшилось — запись уходит, план сменился — новый to, нет плана — уходит', () => {
  const q: Closeups = { current: shot('СР1', 0, 2), waiting: [shot('СР2', 3, 8), shot('СР5', 1, 4), shot('СР9', 0, 2)] };
  const r = syncWaiting(q, counts({ СР2: 2, СР5: 6, СР9: null }));
  expect(r.dropped).toEqual(['СР2', 'СР9']);
  expect(r.q.waiting).toEqual([shot('СР5', 1, 6)]);
  expect(r.q.current).toEqual(shot('СР1', 0, 2));
  expect(syncWaiting(q, counts({ СР2: 8, СР5: 4, СР9: 2 })).q).toEqual(q);
});
