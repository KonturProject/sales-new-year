import { expect, test } from 'vitest';
import { readSound, SOUND_KEY, writeSound } from './pref';

const store = (init: Record<string, string> = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
};

test('по умолчанию выключено', () => {
  expect(SOUND_KEY).toBe('snowSound');
  expect(readSound(store())).toBe(false);
  expect(readSound(store({ snowSound: 'да' }))).toBe(false);
});

test("'1' — включено", () => {
  expect(readSound(store({ snowSound: '1' }))).toBe(true);
});

test("writeSound пишет '1' и '0'", () => {
  const s = store();
  writeSound(s, true);
  expect(s.m.get('snowSound')).toBe('1');
  writeSound(s, false);
  expect(s.m.get('snowSound')).toBe('0');
  expect(readSound(s)).toBe(false);
});

test('хранилище недоступно — выключено, запись молча не падает', () => {
  const broken = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } };
  expect(readSound(broken)).toBe(false);
  expect(() => writeSound(broken, true)).not.toThrow();
});
