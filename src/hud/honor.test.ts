import { describe, expect, test } from 'vitest';
import { honorLines } from './honor';

describe('honorLines: что написано в свитке облёта', () => {
  test('кому, записка в кавычках, подпись — группа, маскот и игрушка', () => {
    expect(honorLines({ name: 'Альфов Т.', group: 'СР3', toy: 'Ёлочный шар', note: '  За первую оплату декабря!  ' })).toEqual({
      title: 'В честь',
      name: 'Альфов Т.',
      note: '«За первую оплату декабря!»',
      sign: 'СР3 · Гринч · игрушка «Ёлочный шар»',
    });
  });

  test('без записки — строки записки нет', () => {
    expect(honorLines({ name: 'Бетов Б.', group: 'СР9', toy: 'Звезда', note: '   ' }).note).toBeNull();
  });
});
