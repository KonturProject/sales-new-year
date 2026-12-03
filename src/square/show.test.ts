import { describe, expect, test } from 'vitest';
import { DEFAULT_SHOW, showConfig, showDue, showParts } from './show';

const at = (hm: string, date = '2026-12-10') => `${date}T${hm}:00+03:00`;

describe('showDue: часовой показ в первые 10 минут часа', () => {
  test('show due at 11:00 and 11:09, not at 11:10', () => {
    expect(showDue(at('11:00'), null, true)).toBe(true);
    expect(showDue(at('11:09'), null, true)).toBe(true);
    expect(showDue(at('11:10'), null, true)).toBe(false);
  });
  test('not twice an hour, again next hour', () => {
    expect(showDue(at('11:05'), at('11:00'), true)).toBe(false);
    expect(showDue(at('12:00'), at('11:00'), true)).toBe(true);
  });
  test('from 10:00 to 17:09: not at 9:05 or 18:00', () => {
    expect(showDue(at('10:00'), null, true)).toBe(true);
    expect(showDue(at('17:09'), null, true)).toBe(true);
    expect(showDue(at('09:05'), null, true)).toBe(false);
    expect(showDue(at('18:00'), null, true)).toBe(false);
  });
  test('not on weekend', () => {
    expect(showDue(at('11:00', '2026-12-12'), null, false)).toBe(false);
  });
  test("yesterday's show does not block today", () => {
    expect(showDue(at('11:02'), at('11:01', '2026-12-09'), true)).toBe(true);
  });
});

describe('showDue по настройкам пульта (03.12)', () => {
  const cfg = { ...DEFAULT_SHOW, from: 12, to: 15 };
  test('свои часы: с 12 до 15 — в 12:00 и 14:05 да, в 11:00 и 15:00 нет', () => {
    expect(showDue(at('12:00'), null, true, cfg)).toBe(true);
    expect(showDue(at('14:05'), null, true, cfg)).toBe(true);
    expect(showDue(at('11:00'), null, true, cfg)).toBe(false);
    expect(showDue(at('15:00'), null, true, cfg)).toBe(false);
  });
  test('выключен или все части выключены — показа нет', () => {
    expect(showDue(at('11:00'), null, true, { ...DEFAULT_SHOW, on: false })).toBe(false);
    expect(showDue(at('11:00'), null, true, { ...DEFAULT_SHOW, rooms: false, shop: false, tour: false })).toBe(false);
    expect(showDue(at('11:00'), null, true, { ...DEFAULT_SHOW, rooms: false, shop: false })).toBe(true);
  });
});

describe('showParts: что играет показ', () => {
  test('по расписанию — включённые части; кнопки — свои части при любых флажках; секунды из настроек', () => {
    const cfg = { ...DEFAULT_SHOW, on: false, tour: false, roomSec: 30, shopSec: 20 };
    expect(showParts(cfg)).toEqual({ rooms: true, shop: true, tour: false, roomMs: 30_000, shopMs: 20_000 });
    expect(showParts(cfg, 'showAll')).toEqual({ rooms: true, shop: true, tour: true, roomMs: 30_000, shopMs: 20_000 });
    expect(showParts(cfg, 'showRooms')).toEqual({ rooms: true, shop: false, tour: false, roomMs: 30_000, shopMs: 20_000 });
    expect(showParts(cfg, 'showTour')).toEqual({ rooms: false, shop: false, tour: true, roomMs: 30_000, shopMs: 20_000 });
  });
  test('снимок старого сервера без настроек — как было', () => {
    expect(showConfig(undefined)).toEqual(DEFAULT_SHOW);
    expect(DEFAULT_SHOW).toEqual({ on: true, rooms: true, shop: true, tour: true, from: 10, to: 18, roomSec: 58, shopSec: 58 });
  });
});
