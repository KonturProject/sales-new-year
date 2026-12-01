import { describe, expect, test } from 'vitest';
import { lightMode, LIGHT_KEY, toggleLight } from './light';

const store = (init: Record<string, string> = {}) => {
  const m = new Map(Object.entries(init));
  return { read: (k: string) => m.get(k) ?? null, write: (k: string, v: string | null) => { if (v === null) m.delete(k); else m.set(k, v); }, m };
};

describe('лёгкий режим: выбор на этом компьютере', () => {
  test('по умолчанию выключен; запомненный выбор включает', () => {
    expect(lightMode(new URLSearchParams(''), store().read)).toBe(false);
    expect(lightMode(new URLSearchParams(''), store({ [LIGHT_KEY]: '1' }).read)).toBe(true);
  });

  test('адрес сильнее запомненного: ?quality=low включает, ?quality=high выключает', () => {
    expect(lightMode(new URLSearchParams('quality=low'), store().read)).toBe(true);
    expect(lightMode(new URLSearchParams('quality=high'), store({ [LIGHT_KEY]: '1' }).read)).toBe(false);
  });

  test('переключение запоминается и снимается', () => {
    const s = store();
    expect(toggleLight(s.read, s.write)).toBe(true);
    expect(s.m.get(LIGHT_KEY)).toBe('1');
    expect(toggleLight(s.read, s.write)).toBe(false);
    expect(s.m.has(LIGHT_KEY)).toBe(false);
  });

  test('хранилище недоступно (приватное окно) — режим выключен, переключение не падает', () => {
    const broken = () => { throw new Error('denied'); };
    expect(lightMode(new URLSearchParams(''), broken)).toBe(false);
    expect(() => toggleLight(broken, broken)).not.toThrow();
  });
});
