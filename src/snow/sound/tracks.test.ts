import { statSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import type { GroupCode } from '@/engine/types';
import { MUSIC_CREDITS, TRACKS } from './tracks';

/** Пять отрывков свободных записей и своя «Ёлочка» (СР9). */
const READY: GroupCode[] = ['СР1', 'СР2', 'СР3', 'СР5', 'СР6', 'СР9'];

describe.each(READY)('%s', (g) => {
  const t = TRACKS[g];

  test('файл отрывка есть и не больше 600 КБ', () => {
    expect(t.file).toMatch(/^assets\/snow\/music\/sr\d\.mp3$/);
    expect(statSync(`public/${t.file}`).size).toBeLessThanOrEqual(600 * 1024);
  });

  test('темп 60–180', () => {
    expect(t.bpm).toBeGreaterThanOrEqual(60);
    expect(t.bpm).toBeLessThanOrEqual(180);
  });

  test('петля 25–40 с, долей кратно 12 — целые такты и в 3/4, и в 4/4', () => {
    const len = t.loopEnd - t.loopStart;
    expect(t.loopStart).toBeGreaterThanOrEqual(0);
    expect(len).toBeGreaterThanOrEqual(25);
    expect(len).toBeLessThanOrEqual(40);
    const beats = (len * t.bpm) / 60;
    expect(Math.abs(beats / 12 - Math.round(beats / 12))).toBeLessThan(0.01);
  });

  test('у записи CC BY в подписи есть автор и лицензия', () => {
    if (t.license === 'CC BY 3.0') expect(t.credit).toMatch(/Kevin MacLeod.*incompetech\.com/);
    expect(t.credit.length).toBeGreaterThan(5);
  });
});

test('строка «Музыка: …» называет каждого автора и лицензию CC BY', () => {
  expect(MUSIC_CREDITS.startsWith('Музыка: ')).toBe(true);
  expect(MUSIC_CREDITS).toContain('Kevin MacLeod (incompetech.com), CC BY 3.0');
  expect(MUSIC_CREDITS).toContain('ВВС США');
  expect(MUSIC_CREDITS).toContain('Бекман');
});

test('строка авторов ссылается на лицензию CC BY 3.0', () => {
  expect(MUSIC_CREDITS).toContain('creativecommons.org/licenses/by/3.0');
});
