import { describe, expect, test } from 'vitest';
import { formatRub, parseRub, plural, rubInput, rubNumber, ruNum } from './format';

describe('ruNum', () => {
  test('дробное — с запятой, целое — без «,0»', () => {
    expect(ruNum(1.5)).toBe('1,5');
    expect(ruNum(2)).toBe('2');
    expect(ruNum(0.25)).toBe('0,25');
    expect(ruNum(0)).toBe('0');
    expect(ruNum(10.5)).toBe('10,5');
  });
});

describe('рубли', () => {
  test('rubNumber / formatRub', () => {
    expect(formatRub(1_250_000)).toBe('12\u00a0500\u00a0₽');
    expect(formatRub(1_250_050)).toBe('12\u00a0500,50\u00a0₽');
    expect(formatRub(5)).toBe('0,05\u00a0₽');
    expect(formatRub(0)).toBe('0\u00a0₽');
    expect(formatRub(-890_000)).toBe('−8\u00a0900\u00a0₽');
    expect(rubNumber(100_000_000_000)).toBe('1\u00a0000\u00a0000\u00a0000');
  });

  test('parseRub: только целой строкой (решение владельца 04.12)', () => {
    expect(['12500', '12500,5', '12500.05', '0,29', ' 7 ', '\u00a012500\t'].map(parseRub)).toEqual([1_250_000, 1_250_050, 1_250_005, 29, 700, 1_250_000]);
    expect(['12 500', '12\u00a0500', '12\u202f500', '12 500,50', '12.500', '1e3', '-5', '+5', '', ' ', '12,', ',5', '12,5,0', '12р', 'abc'].map(parseRub)).toEqual(Array(15).fill(null));
  });

  test('parseRub: слишком длинное число — null, а не неточные копейки', () => {
    expect(parseRub('99999999999999999999')).toBeNull();
  });

  test('rubInput — обратное к parseRub', () => {
    expect([1_250_000, 1_250_050, 29, 0].map(rubInput)).toEqual(['12500', '12500,50', '0,29', '0']);
    for (const kop of [1, 29, 1_250_050, 100_000_000_000]) expect(parseRub(rubInput(kop))).toBe(kop);
  });

  test('plural', () => {
    const f: [string, string, string] = ['конфета', 'конфеты', 'конфет'];
    expect([0, 1, 2, 5, 11, 21, 112].map((n) => plural(n, f))).toEqual(['конфет', 'конфета', 'конфеты', 'конфет', 'конфет', 'конфета', 'конфет']);
  });
});
