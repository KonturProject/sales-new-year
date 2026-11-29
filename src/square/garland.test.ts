import { describe, expect, test } from 'vitest';
import { FESTIVE, garlandColors, SILVER } from './garland';

const RED = 0xc8473b;
const BLUE = 0x3f7fc4;
const F = FESTIVE;

describe('garlandColors: гирлянда недели (спека 4.6, по просьбе владельца — многоцветная)', () => {
  test('один победитель: цвет группы через лампочку, между ними — праздничные цвета по кругу', () => {
    expect(garlandColors(['СР1'], 6)).toEqual([RED, F[0], RED, F[1], RED, F[2]]);
  });

  test('у СР5 лампочки серебристые', () => {
    expect(garlandColors(['СР5'], 4)).toEqual([SILVER, F[0], SILVER, F[1]]);
  });

  test('ничья — пополам: левая половина первой группы, правая — второй', () => {
    expect(garlandColors(['СР1', 'СР9'], 8)).toEqual([RED, F[0], RED, F[1], BLUE, F[2], BLUE, F[3]]);
  });

  test('без победителя — праздничные цвета подряд', () => {
    expect(garlandColors([], 3)).toEqual([F[0], F[1], F[2]]);
  });

  test('гирлянда пёстрая: на десяти лампочках не меньше пяти разных цветов', () => {
    expect(new Set(garlandColors(['СР3'], 10)).size).toBeGreaterThanOrEqual(5);
  });
});
