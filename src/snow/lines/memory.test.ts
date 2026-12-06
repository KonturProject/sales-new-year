import { expect, test } from 'vitest';
import { firstToday, GREET_KEY } from './memory';

const memory = (init: Record<string, string> = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
};
const broken = {
  getItem: (): string | null => { throw new Error('SecurityError'); },
  setItem: (): void => { throw new Error('QuotaExceededError'); },
};

test('firstToday: первый показ за день — да и запоминает день; второй — нет; новый день — да', () => {
  const st = memory();
  expect(firstToday(st, '2026-12-08')).toBe(true);
  expect(st.m.get(GREET_KEY)).toBe('2026-12-08');
  expect(firstToday(st, '2026-12-08')).toBe(false);
  expect(firstToday(st, '2026-12-09')).toBe(true);
  expect(firstToday(st, '2026-12-09')).toBe(false);
});

test('firstToday: день уже в хранилище (перезагрузка страницы) — нет', () => {
  expect(firstToday(memory({ [GREET_KEY]: '2026-12-10' }), '2026-12-10')).toBe(false);
});

test('firstToday: хранилище недоступно — да без ошибки, второй раз за день в этой странице — нет', () => {
  expect(firstToday(broken, '2026-12-11')).toBe(true);
  expect(firstToday(broken, '2026-12-11')).toBe(false);
  expect(firstToday(broken, '2026-12-12')).toBe(true);
});
