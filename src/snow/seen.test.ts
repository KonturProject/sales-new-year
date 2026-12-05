import { expect, test } from 'vitest';
import { seenFinals } from './seen';

const memory = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
};

test('seenFinals: помнит увиденные финалы в браузере; битая запись — с чистого листа; приватное окно — в памяти страницы', () => {
  const st = memory();
  const a = seenFinals(st);
  expect(a.keys().size).toBe(0);
  a.add('1@x');
  expect(seenFinals(st).keys()).toEqual(new Set(['1@x']));
  st.m.set('snowFinalsSeen', '{oops');
  expect(seenFinals(st).keys().size).toBe(0);
  const broken = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('denied'); } };
  const b = seenFinals(broken);
  b.add('2@y');
  expect(b.keys()).toEqual(new Set(['2@y']));
});
