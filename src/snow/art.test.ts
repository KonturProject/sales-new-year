import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { GROUPS } from '@/engine/types';
import { SACK_CELL, SNOW_ART, SNOW_POSE, snowArtPaths } from './art';

test('все картинки поляны лежат в public', () => {
  for (const p of snowArtPaths()) expect(existsSync(`public/${p}`), p).toBe(true);
});

test('у каждой группы свой лист Снегурочки', () => {
  const hashes = GROUPS.map((g) => createHash('sha1').update(readFileSync(`public/${SNOW_ART.mascots[g]}`)).digest('hex'));
  expect(new Set(hashes).size).toBe(6);
});

test('сладостей 12 кадров, мешок — 6 кадров в ряд', () => {
  const json = JSON.parse(readFileSync(`public/${SNOW_ART.sweets.frames}`, 'utf8')) as { frames: Record<string, unknown> };
  expect(Object.keys(json.frames)).toHaveLength(12);
  const png = readFileSync(`public/${SNOW_ART.sack}`);
  expect(png.subarray(0, 4).toString()).toBe('RIFF');
  expect(SACK_CELL).toEqual({ w: 256, h: 256 });
  expect(SNOW_POSE.dance).toEqual([5, 6, 7]);
});
