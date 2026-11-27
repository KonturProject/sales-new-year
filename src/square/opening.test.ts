import { describe, expect, test } from 'vitest';
import { openingDue } from './opening';

const at = (day: string, hhmm: string) => `${day}T${hhmm}:00+03:00`;
const START = '2026-12-01';

describe('openingDue: сцена открытия один раз на экран 01.12 с 10:00 до 10:30', () => {
  test('09:59 — нет (ещё «Лавка открывается»)', () => {
    expect(openingDue(at(START, '09:59'), START, null)).toBe(false);
  });

  test('10:00 — да; уже показана сегодня — нет', () => {
    expect(openingDue(at(START, '10:00'), START, null)).toBe(true);
    expect(openingDue(at(START, '10:12'), START, START)).toBe(false);
  });

  test('10:31 — нет (опоздавший экран открывается без сцены)', () => {
    expect(openingDue(at(START, '10:31'), START, null)).toBe(false);
  });

  test('другой день — нет', () => {
    expect(openingDue(at('2026-12-02', '10:05'), START, null)).toBe(false);
  });
});
