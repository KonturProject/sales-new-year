import { describe, expect, test } from 'vitest';
import { candyPath, POUR, pourPlan, pourSlots, spawnOf } from './pour';

/** Полуширина силуэта открытого мешка (кадр 5) по высоте — замер листа `sack.webp`, доли ширины мешка. */
const half = (y: number) => (y < 0.12 ? 0.27 : y <= 0.58 ? 0.36 : y <= 0.75 ? 0.3 : 0.34);
const R = POUR.candy / 2;

describe('pourSlots: места конфет в мешке', () => {
  const slots = pourSlots(7);

  test('21 место в мешке и 3 горкой над горлом', () => {
    expect(slots).toHaveLength(POUR.body + POUR.heap);
    expect(POUR.body).toBe(21);
    expect(POUR.heap).toBe(3);
  });

  test('места в мешке — внутри силуэта с запасом на конфету, не ниже дна', () => {
    for (const s of slots.slice(0, POUR.body)) {
      expect(Math.abs(s.x) + R).toBeLessThanOrEqual(half(s.y) + 1e-9);
      expect(Math.abs(s.x) + R).toBeLessThanOrEqual(half(s.y + R) + 1e-9);
      expect(s.y - R).toBeGreaterThanOrEqual(0.08);
      expect(s.y + R).toBeLessThanOrEqual(POUR.rim + R);
    }
  });

  test('горка — над горлом, узкая', () => {
    for (const s of slots.slice(POUR.body)) {
      expect(s.y).toBeGreaterThan(POUR.rim);
      expect(Math.abs(s.x)).toBeLessThanOrEqual(0.1);
    }
  });

  test('заполняются снизу вверх: ряд следующей не ниже ряда предыдущей', () => {
    const row = (y: number) => Math.round(y / 0.12);
    for (let i = 1; i < slots.length; i++) expect(row(slots[i].y)).toBeGreaterThanOrEqual(row(slots[i - 1].y));
  });

  test('не налезают друг на друга больше чем на треть', () => {
    for (let i = 0; i < slots.length; i++) {
      for (let j = i + 1; j < slots.length; j++) {
        expect(Math.hypot(slots[i].x - slots[j].x, slots[i].y - slots[j].y)).toBeGreaterThan(POUR.candy * 0.7);
      }
    }
  });

  test('одно зерно — одна раскладка; другое зерно — другая', () => {
    expect(pourSlots(7)).toEqual(slots);
    expect(pourSlots(8)).not.toEqual(slots);
    for (const s of slots) expect(Number.isInteger(s.sweet) && s.sweet >= 0 && s.sweet < 12).toBe(true);
  });
});

describe('pourPlan: сколько лежит и сколько падает', () => {
  test('в непустом мешке половина мест занята; в пустом — ничего', () => {
    expect(pourPlan(37, 39).prefill).toBe(11);
    expect(pourPlan(0, 5).prefill).toBe(0);
  });

  test('видимых — сколько добавилось, но не больше свободных мест и не меньше одной', () => {
    expect(pourPlan(37, 39).count).toBe(2);
    expect(pourPlan(37, 137).count).toBe(POUR.body + POUR.heap - 11);
    expect(pourPlan(0, 100).count).toBe(POUR.body + POUR.heap);
    expect(pourPlan(10, 10).count).toBe(1);
  });

  test('последняя доводит число до цели: шаг = прибавка / видимых', () => {
    const p = pourPlan(37, 137);
    expect(p.step * p.count).toBeCloseTo(100, 9);
  });

  test('интервал 90–300 мс, всё насыпание с полётом последней — не дольше 3,2 с', () => {
    for (const [a, b] of [[37, 38], [37, 40], [37, 60], [0, 200], [120, 121]]) {
      const p = pourPlan(a, b);
      expect(p.intervalMs).toBeGreaterThanOrEqual(90);
      expect(p.intervalMs).toBeLessThanOrEqual(300);
      expect((p.count - 1) * p.intervalMs + POUR.flightMs).toBeLessThanOrEqual(3200);
    }
  });
});

describe('candyPath: полёт конфеты', () => {
  const from = spawnOf(3, 5);
  const to = { x: 0.21, y: 0.17 };

  test('появляется над горлом, по центру', () => {
    expect(from.y).toBeGreaterThan(POUR.rim + 0.2);
    expect(Math.abs(from.x)).toBeLessThanOrEqual(0.12);
  });

  test('начало и конец — точки появления и места', () => {
    expect(candyPath(0, from, to)).toEqual(from);
    expect(candyPath(1, from, to)).toEqual(to);
    expect(candyPath(2, from, to)).toEqual(to);
  });

  test('падает с ускорением и проходит через горло, не задевая край', () => {
    expect(from.y - candyPath(0.5, from, to).y).toBeLessThan((from.y - to.y) / 2);
    for (let t = 0; t <= 1; t += 0.05) {
      const p = candyPath(t, from, to);
      if (p.y <= POUR.rim + R) expect(Math.abs(p.x) + R).toBeLessThanOrEqual(0.36);
    }
  });
});
