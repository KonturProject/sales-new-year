import { describe, expect, test } from 'vitest';
import { emptySnapshot } from '@/data/testkit';
import { buy } from '@/engine/testkit';
import { replaceToyBody, toyOfDayRows } from './toyOfDay';

// 10.12 — четверг, 11.12 — пятница, 12.12 — суббота (выходной по умолчанию)
const at = (serverNow: string, over = {}) => emptySnapshot(1, { serverNow, ...over });

describe('toyOfDayRows: игрушка дня сегодня и завтра', () => {
  test('утром: сегодня в продаже, завтра выйдет утром — обе можно заменить', () => {
    const rows = toyOfDayRows(at('2026-12-10T10:00:00+03:00'));
    expect(rows.map((r) => [r.date, r.title, r.item, r.status, r.canReplace])).toEqual([
      ['2026-12-10', 'Сегодня, 10.12', 502, 'в продаже до 18:00', true],
      ['2026-12-11', 'Завтра, 11.12', 503, 'выйдет утром', true],
    ]);
    expect(rows[0]!.name).toBe('Музыкальная шкатулка');
  });

  test('купленную не заменить: показана купленная игрушка и группа', () => {
    const rows = toyOfDayRows(at('2026-12-10T12:00:00+03:00', { purchases: [buy(7, 'СР3', 502, 30, { date: '2026-12-10' })] }));
    expect(rows[0]).toMatchObject({ item: 502, status: 'купила СР3', canReplace: false });
    expect(rows[1]!.canReplace).toBe(true);
  });

  test('после 18:00 сегодняшняя ушла — менять незачем; завтрашнюю можно', () => {
    const rows = toyOfDayRows(at('2026-12-10T18:00:00+03:00'));
    expect(rows[0]).toMatchObject({ status: 'ушла в 18:00', canReplace: false });
    expect(rows[1]!.canReplace).toBe(true);
  });

  test('выходной: витрина закрыта, замены нет', () => {
    const rows = toyOfDayRows(at('2026-12-11T10:00:00+03:00'));
    expect(rows[1]).toMatchObject({ date: '2026-12-12', status: 'выходной', canReplace: false });
  });

  test('замена координатора видна в строке', () => {
    const rows = toyOfDayRows(at('2026-12-10T10:00:00+03:00', { toyOfDay: { '2026-12-11': 507 } }));
    expect(rows[1]).toMatchObject({ item: 507, canReplace: true });
  });
});

describe('replaceToyBody: тело setToyOfDay', () => {
  const rows = toyOfDayRows(at('2026-12-10T10:00:00+03:00'));
  test('только игрушка из восьми и не та же самая', () => {
    expect(replaceToyBody(rows[1]!, 506)).toEqual({ body: { date: '2026-12-11', item: 506 } });
    expect(replaceToyBody(rows[1]!, 503)).toEqual({ error: 'Эта игрушка уже стоит на этот день' });
    expect(replaceToyBody(rows[1]!, 14)).toEqual({ error: 'Выберите игрушку из коллекции Круэллы' });
  });
  test('купленную или ушедшую не заменить', () => {
    const late = toyOfDayRows(at('2026-12-10T18:30:00+03:00'));
    expect(replaceToyBody(late[0]!, 506)).toEqual({ error: 'Эту игрушку дня уже не заменить' });
  });
});
