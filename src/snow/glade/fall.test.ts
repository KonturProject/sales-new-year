import { expect, test } from 'vitest';
import { fallPlan } from './fall';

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
