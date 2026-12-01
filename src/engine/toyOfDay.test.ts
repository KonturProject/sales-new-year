import { describe, expect, test } from 'vitest';
import { buy } from './testkit';
import { DAY_UNTIL, toyOfDayItem, toyOfDayState } from './toyOfDay';

describe('игрушка дня: какая', () => {
  test('по умолчанию — по кругу коллекции с 01.12', () => {
    expect(toyOfDayItem('2026-12-01', {})).toBe(501);
    expect(toyOfDayItem('2026-12-08', {})).toBe(508);
    expect(toyOfDayItem('2026-12-09', {})).toBe(501);
  });
  test('замена координатора сильнее', () => {
    expect(toyOfDayItem('2026-12-04', { '2026-12-04': 506 })).toBe(506);
    expect(toyOfDayItem('2026-12-05', { '2026-12-04': 506 })).toBe(505);
  });
});

describe('игрушка дня: состояние', () => {
  const day = '2026-12-02';
  const base = { date: day, working: true, overrides: {} };
  test('до 18:00 и никто не купил — в продаже', () => {
    expect(DAY_UNTIL).toBe('18:00');
    expect(toyOfDayState({ ...base, purchases: [], time: '17:59' })).toEqual({ item: 502, status: 'open', group: null, purchaseId: null });
  });
  test('купили — у кого и какой записью; и после 18:00 остаётся «куплена»', () => {
    const p = buy(7, 'СР5', 502, 30);
    expect(toyOfDayState({ ...base, purchases: [p], time: '12:00' })).toEqual({ item: 502, status: 'bought', group: 'СР5', purchaseId: 7 });
    expect(toyOfDayState({ ...base, purchases: [p], time: '18:30' }).status).toBe('bought');
  });
  test('18:00 и позже без покупки — ушла', () => {
    expect(toyOfDayState({ ...base, purchases: [], time: '18:00' }).status).toBe('gone');
  });
  test('выходной — витрина закрыта', () => {
    expect(toyOfDayState({ ...base, working: false, purchases: [], time: '12:00' }).status).toBe('rest');
  });
  test('отменённая покупка не в счёт — снова в продаже; вчерашняя — тоже', () => {
    const cancelled = buy(7, 'СР5', 502, 30, { cancelledAt: '2026-12-02T12:30:00+03:00' });
    const yesterday = buy(3, 'СР1', 501, 10, { date: '2026-12-01' });
    expect(toyOfDayState({ ...base, purchases: [cancelled, yesterday], time: '13:00' }).status).toBe('open');
  });
});
