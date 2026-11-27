import { describe, expect, test } from 'vitest';
import { emptySnapshot } from '@/data/testkit';
import { daysWord, screenState, signLines } from './state';

const at = (day: string, hhmm: string) => `${day}T${hhmm}:00+03:00`;

describe('screenState: состояния экрана (спека 6.4)', () => {
  test('нет снимка: загрузка; неверный ключ — всегда ключ', () => {
    expect(screenState({ snapshot: null, link: null, nowIso: null })).toEqual({ kind: 'loading', offline: false });
    expect(screenState({ snapshot: emptySnapshot(), link: 'key', nowIso: at('2026-12-10', '12:00') }).kind).toBe('key');
  });

  test('до 10:00 первого дня — «Лавка открывается»; с 10:00 — игра', () => {
    const s = emptySnapshot();
    expect(screenState({ snapshot: s, link: 'ok', nowIso: at('2026-11-30', '18:00') }).kind).toBe('before');
    expect(screenState({ snapshot: s, link: 'ok', nowIso: at('2026-12-01', '09:59') }).kind).toBe('before');
    expect(screenState({ snapshot: s, link: 'ok', nowIso: at('2026-12-01', '10:00') }).kind).toBe('game');
  });

  test('выходной — площадь отдыхает; финал; после игры', () => {
    const s = emptySnapshot();
    expect(screenState({ snapshot: s, link: 'ok', nowIso: at('2026-12-12', '13:00') }).kind).toBe('rest');
    expect(screenState({ snapshot: { ...s, finale: { cutoff: '2026-12-29', at: at('2026-12-30', '13:00') } }, link: 'ok', nowIso: at('2026-12-30', '13:05') }).kind).toBe('finale');
    expect(screenState({ snapshot: s, link: 'ok', nowIso: at('2026-12-31', '10:00') }).kind).toBe('after');
  });

  test('сборка без адреса сервера — «Игра ещё не запущена» (демо работает)', () => {
    expect(screenState({ snapshot: null, link: null, nowIso: null, unset: true }).kind).toBe('unset');
    expect(screenState({ snapshot: emptySnapshot(), link: 'ok', nowIso: at('2026-12-10', '12:00'), unset: false }).kind).toBe('game');
  });

  test('нет связи — площадь живёт на последнем снимке, с пометкой', () => {
    expect(screenState({ snapshot: emptySnapshot(), link: 'offline', nowIso: at('2026-12-10', '12:00') })).toEqual({ kind: 'game', offline: true });
  });
});

describe('вывеска', () => {
  test('дни по-русски', () => {
    expect([1, 2, 5, 11, 21, 22, 25, 30].map(daysWord)).toEqual(['день', 'дня', 'дней', 'дней', 'день', 'дня', 'дней', 'дней']);
  });

  test('дата и сколько до Нового года', () => {
    expect(signLines('2026-12-01')).toEqual({ title: 'Новогодняя площадь', sub: ['1 декабря · до Нового года ', '31', ' день'] });
    expect(signLines('2026-12-29').sub).toEqual(['29 декабря · до Нового года ', '3', ' дня']);
    expect(signLines('2026-12-31').sub).toEqual(['31 декабря · завтра Новый год!', '', '']);
  });
});
