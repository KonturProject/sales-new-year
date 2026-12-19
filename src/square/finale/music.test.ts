import { expect, test } from 'vitest';
import type { Act } from './plan';
import { FINALE_CREDITS, FINALE_TRACKS, musicCues, readSquareSound, SQUARE_SOUND_KEY, writeSquareSound } from './music';

const act = (id: Act['id'], music: Act['music']): Act => ({ id, ms: 1000, music });

test('смена музыки — на первом шаге с новым номером: 1 с ночи, 2 с номинаций, 3 со звезды', () => {
  const acts = [act('night', 1), act('branch', 1), act('best', 1), act('grinch', 1), act('nominations', 2), act('star', 3), act('people', 3), act('bow', 3)];
  expect(musicCues(acts)).toEqual([{ music: 1, act: 'night' }, { music: 2, act: 'nominations' }, { music: 3, act: 'star' }]);
  expect(musicCues([act('night', 1), act('grinch', 1), act('nominations', 2), act('star', 3)]).map((c) => c.act)).toEqual(['night', 'nominations', 'star']);
});

test('три отрывка «Щелкунчика» и строка авторов (для CC BY обязательна)', () => {
  expect(FINALE_TRACKS[1].file).toBe('assets/finale/music/sugarplum.mp3');
  expect(FINALE_TRACKS[2].file).toBe('assets/finale/music/trepak.mp3');
  expect(FINALE_TRACKS[3].file).toBe('assets/finale/music/waltz.mp3');
  for (const s of ['Чайковский', 'Kevin MacLeod', 'Philip Milman', 'CC BY 3.0', 'ВВС США', 'общественное достояние']) expect(FINALE_CREDITS).toContain(s);
});

test('«Звук» на ТВ: по умолчанию выключен, выбор запоминается; хранилище закрыто — без ошибок', () => {
  const m = new Map<string, string>();
  const store = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
  expect(SQUARE_SOUND_KEY).toBe('squareSound');
  expect(readSquareSound(store)).toBe(false);
  writeSquareSound(store, true);
  expect(readSquareSound(store)).toBe(true);
  const broken = { getItem: () => { throw new Error('x'); }, setItem: () => { throw new Error('x'); } };
  expect(readSquareSound(broken)).toBe(false);
  expect(() => writeSquareSound(broken, true)).not.toThrow();
});
