import { expect, test } from 'vitest';
import { candyStep, fallDeadlineMs, fallPlan, fallShown, fallUpdate, HURRY_MAX, HURRY_MS, hurryFall } from './fall';

test('fallPlan: одна конфета медленно, много — быстрее, видимых не больше 175', () => {
  expect(fallPlan(1)).toEqual({ count: 1, intervalMs: 350, step: 1 });
  expect(fallPlan(30).intervalMs).toBe(300);
  expect(fallPlan(80)).toEqual({ count: 80, intervalMs: 113, step: 1 });
  const big = fallPlan(1000);
  expect([big.count, big.intervalMs]).toEqual([175, 60]);
  expect(big.step).toBeCloseTo(1000 / 175, 10);
});

test('fallPlan: падение одного начисления — не дольше 12 с', () => {
  for (const n of [1, 2, 7, 30, 80, 150, 175, 176, 1000]) {
    const p = fallPlan(n);
    expect(p.count * p.intervalMs + 1500, String(n)).toBeLessThanOrEqual(12000);
  }
});

test('fallShown: число растёт от старта по попаданиям, последнее — ровно цель, без накопленной ошибки', () => {
  expect([0, 1, 2, 3].map((h) => fallShown(10, 13, h, 3))).toEqual([10, 11, 12, 13]);
  // 210 конфет показывают 175 попаданий: шаг 1,2 без скачка в конце
  const shown = Array.from({ length: 176 }, (_, h) => fallShown(0, 210, h, 175));
  expect(shown.at(-1)).toBe(210);
  expect(Math.max(...shown.slice(1).map((v, i) => v - shown[i]!))).toBeLessThanOrEqual(2);
});

test('candyStep: попадание — ниже линии, уснула или живёт дольше 3 с; впечатать — уснула, 0,15 с после попадания или 3 с жизни', () => {
  const c = (o: Partial<Parameters<typeof candyStep>[0]>) => ({ born: 0, hitAt: null, sleeping: false, below: false, ...o });
  expect(candyStep(c({}), 500)).toEqual({ hit: false, stamp: false });
  expect(candyStep(c({ below: true }), 500)).toEqual({ hit: true, stamp: false });
  expect(candyStep(c({ sleeping: true }), 500)).toEqual({ hit: true, stamp: true });
  expect(candyStep(c({}), 3001)).toEqual({ hit: true, stamp: true });
  // осадка короткая: в узкой чаше живые тела не копятся и не перелетают через стенки
  expect(candyStep(c({ hitAt: 600 }), 750)).toEqual({ hit: false, stamp: false });
  expect(candyStep(c({ hitAt: 600 }), 751)).toEqual({ hit: false, stamp: true });
  expect(candyStep(c({ hitAt: 600, sleeping: true }), 700)).toEqual({ hit: false, stamp: true });
});

test('fallDeadlineMs: жёсткий конец падения — после последней конфеты осадка и 3 с запаса, не больше 15 с', () => {
  for (const n of [1, 7, 80, 175, 1000]) expect(fallDeadlineMs(n), String(n)).toBeLessThanOrEqual(15000);
  expect(fallDeadlineMs(1)).toBe(350 + 150 + 3000);
});

test('fallUpdate: снимок без события во время падения — выше цели догоняем, ниже или без плана — заканчиваем молча', () => {
  expect(fallUpdate(50, 55)).toBe('retarget');
  expect(fallUpdate(50, 50)).toBe('retarget');
  expect(fallUpdate(50, 12)).toBe('finish');
  expect(fallUpdate(50, null)).toBe('finish');
});

test('hurryFall: 100 в очереди → 25, total меньше на 75, интервал 60 — досыпаем за 1,5 с', () => {
  expect(hurryFall({ queue: 100, total: 175 })).toEqual({ queue: 25, total: 100, intervalMs: 60 });
  expect(HURRY_MAX * HURRY_MS).toBeLessThanOrEqual(1500);
});

test('hurryFall: 10 в очереди — без изменений, интервал 60', () => {
  expect(hurryFall({ queue: 10, total: 30 })).toEqual({ queue: 10, total: 30, intervalMs: 60 });
});

test('после hurryFall последнее попадание — ровно цель', () => {
  const plan = fallPlan(400);
  const hits = 40;
  const h = hurryFall({ queue: plan.count - hits, total: plan.count });
  expect(fallShown(10, 410, hits, h.total)).toBeLessThan(410);
  expect(fallShown(10, 410, h.total, h.total)).toBe(410);
  expect(h.total - hits).toBe(h.queue);
});
