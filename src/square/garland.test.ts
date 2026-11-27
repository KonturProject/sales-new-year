import { describe, expect, test } from 'vitest';
import { garlandColors, SILVER, WARM } from './garland';

const RED = 0xc8473b;
const BLUE = 0x3f7fc4;

describe('garlandColors: гирлянда недели (спека 4.6)', () => {
  test('один победитель: цвет группы вперемежку с тёплым', () => {
    expect(garlandColors(['СР1'], 5)).toEqual([RED, WARM, RED, WARM, RED]);
  });

  test('у СР5 лампочки серебристые', () => {
    expect(garlandColors(['СР5'], 4)).toEqual([SILVER, WARM, SILVER, WARM]);
  });

  test('ничья — пополам: левая половина первой группы, правая — второй', () => {
    expect(garlandColors(['СР1', 'СР9'], 8)).toEqual([RED, WARM, RED, WARM, BLUE, WARM, BLUE, WARM]);
  });

  test('без победителя (неделя не решена) — тёплая', () => {
    expect(garlandColors([], 3)).toEqual([WARM, WARM, WARM]);
  });
});
