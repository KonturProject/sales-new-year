import { describe, expect, test } from 'vitest';
import { showDue } from './show';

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
