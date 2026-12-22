import { existsSync } from 'node:fs';
import { expect, test } from 'vitest';
import { CATALOG, COLORS } from '@/engine/catalog';
import { GROUPS } from '@/engine/types';
import { ART, artPaths, FINALE_ART, iconPath, LEAD_EXTRA_POSE, MASCOT_EXTRA_POSE, PEOPLE_POSE, ROOM_ART, STAFF_ROLES, thingArt } from './art';

test('все картинки манифеста лежат в public', () => {
  for (const p of artPaths()) expect(existsSync(`public/${p}`), p).toBe(true);
});

test('у каждого товара каталога есть иконка', () => {
  for (const i of CATALOG) expect(existsSync(`public/${iconPath(i.art)}`), `${i.code} ${i.name}`).toBe(true);
});

test('у каждой группы свой лист маскота', () => {
  expect(new Set(GROUPS.map((g) => ART.mascots[g])).size).toBe(6);
});

test('у каждой группы своя комната (волна 2б)', () => {
  expect(new Set(GROUPS.map((g) => ROOM_ART[g])).size).toBe(6);
  for (const g of GROUPS) expect(existsSync(`public/${ROOM_ART[g]}`), g).toBe(true);
});

test('у каждой вещи комнаты картинки во всех пяти цветах (волна 2б)', () => {
  const missing = CATALOG.filter((i) => i.place).flatMap((i) => Array.from({ length: COLORS }, (_, c) => thingArt(i.code, c)).filter((p) => !existsSync(`public/${p}`)));
  expect(missing).toEqual([]);
});

test('финал (спека 14.8, 14.11): листы людей — два образа на роль, Круэлла и маскоты — дополнительные кадры; всё в манифесте', () => {
  const paths = artPaths();
  for (const role of ['organizer', 'sales', 'product'] as const) {
    for (const look of [1, 2] as const) expect(paths).toContain(FINALE_ART.people(role, look));
  }
  expect(FINALE_ART.people('sales', 2)).toBe('assets/finale/people-sales-2.webp');
  // спека 15.1: новые трое — один наряд, без выбора в админке
  expect(STAFF_ROLES).toEqual(['training', 'trainer', 'recruiter']);
  expect(FINALE_ART.staff('trainer')).toBe('assets/finale/people-trainer.webp');
  for (const role of STAFF_ROLES) expect(paths).toContain(FINALE_ART.staff(role));
  expect(paths).toContain(FINALE_ART.kids);
  expect(paths).toContain(FINALE_ART.leadExtra);
  for (const g of GROUPS) expect(paths).toContain(FINALE_ART.mascotExtra[g]);
  expect(new Set(GROUPS.map((g) => FINALE_ART.mascotExtra[g])).size).toBe(6);
});

test('кадры финала: люди 12 (стоит, машет, радуется, поклон, шаг ×4, замах, говорит, хлопает, смеётся); Круэлла и маскоты — поклон, замах, говорит, хлопает', () => {
  expect(PEOPLE_POSE).toEqual({ stand: 0, wave: 1, joy: 2, bow: 3, walk: [4, 5, 6, 7], throw: 8, talk: 9, clap: 10, laugh: 11 });
  expect(LEAD_EXTRA_POSE).toEqual({ bow: 0, throw: 1, talk: 2, clap: 3, walk: [4, 5, 6, 7] });
  expect(MASCOT_EXTRA_POSE).toEqual({ bow: 0, throw: 1, talk: 2, clap: 3 });
});
