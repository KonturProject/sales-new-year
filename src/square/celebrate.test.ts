import { describe, expect, test } from 'vitest';
import { cheerLine, CHEER_LINES, pickOther, REPEAT_MS, repeatDue } from './celebrate';

const at = (hhmm: string, day = '2026-12-04') => `${day}T${hhmm}:00+03:00`;

describe('поздравления с платёжкой', () => {
  test('кто приходит кружиться — случайный, но не сам продавший и не занятые', () => {
    expect(pickOther(['СР1', 'СР2', 'СР3'], ['СР1', 'СР3'], () => 0.99)).toBe('СР2');
    expect(pickOther(['СР1', 'СР2'], ['СР1', 'СР2'], () => 0.5)).toBeNull();
    const seen = new Set(Array.from({ length: 50 }, (_, i) => pickOther(['СР1', 'СР2', 'СР3', 'СР5'], ['СР1'], () => (i % 10) / 10)));
    expect(seen).toEqual(new Set(['СР2', 'СР3', 'СР5']));
  });

  test('через 30 минут без новой платёжки поздравления продолжаются', () => {
    const sale = Date.parse(at('11:00'));
    expect(REPEAT_MS).toBe(30 * 60 * 1000);
    expect(repeatDue({ saleAt: sale, visitAt: sale, now: at('11:29') })).toBe(false);
    expect(repeatDue({ saleAt: sale, visitAt: sale, now: at('11:30') })).toBe(true);
    expect(repeatDue({ saleAt: sale, visitAt: Date.parse(at('11:30')), now: at('11:45') })).toBe(false);
    expect(repeatDue({ saleAt: sale, visitAt: Date.parse(at('11:30')), now: at('12:00') })).toBe(true);
  });

  test('после 18:00, на другой день и без платёжек — не продолжаются', () => {
    const sale = Date.parse(at('17:20'));
    expect(repeatDue({ saleAt: sale, visitAt: sale, now: at('18:05') })).toBe(false);
    expect(repeatDue({ saleAt: sale, visitAt: sale, now: at('10:30', '2026-12-05') })).toBe(false);
    expect(repeatDue({ saleAt: null, visitAt: null, now: at('12:00') })).toBe(false);
  });

  test('реплики соседей: с именем маскота, короткие', () => {
    expect(CHEER_LINES.some((l) => l.includes('{name}'))).toBe(true);
    for (let i = 0; i < 20; i++) {
      const line = cheerLine(i, 'Знайка');
      expect(line).not.toContain('{name}');
      expect(line.length).toBeLessThanOrEqual(24);
    }
  });
});
