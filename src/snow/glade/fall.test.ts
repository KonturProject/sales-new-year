import { expect, test } from 'vitest';
import { fallShown, fallUpdate, HURRY_MAX, HURRY_MS, hurryFall } from './fall';
import { pourPlan } from './pour';

test('fallShown: число растёт от старта по попаданиям, последнее — ровно цель, без накопленной ошибки', () => {
  expect([0, 1, 2, 3].map((h) => fallShown(10, 13, h, 3))).toEqual([10, 11, 12, 13]);
  // 210 конфет показывают 175 попаданий: шаг 1,2 без скачка в конце
  const shown = Array.from({ length: 176 }, (_, h) => fallShown(0, 210, h, 175));
  expect(shown.at(-1)).toBe(210);
  expect(Math.max(...shown.slice(1).map((v, i) => v - shown[i]!))).toBeLessThanOrEqual(2);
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
  const plan = pourPlan(10, 410);
  const hits = 5;
  const h = hurryFall({ queue: plan.count - hits, total: plan.count });
  expect(fallShown(10, 410, hits, h.total)).toBeLessThan(410);
  expect(fallShown(10, 410, h.total, h.total)).toBe(410);
  expect(h.total - hits).toBe(h.queue);
});
