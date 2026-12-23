import { describe, expect, test } from 'vitest';
import { DIRECTOR_TEXT_DEFAULT, DIRECTOR_TEXT_MAX, directorError, directorOf, directorPhrase, planHint, readMs } from './director';

describe('поздравление генерального директора (спека 16)', () => {
  test('нет данных с сервера — фраза и наряд по умолчанию', () => {
    expect(directorOf(null)).toEqual({ text: DIRECTOR_TEXT_DEFAULT, look: 1 });
    expect(directorOf(undefined)).toEqual({ text: DIRECTOR_TEXT_DEFAULT, look: 1 });
    expect(directorOf({ text: '  ', look: 2 })).toEqual({ text: DIRECTOR_TEXT_DEFAULT, look: 2 });
  });

  test('своя фраза: строки без пробелов по краям и без пустых, не больше четырёх', () => {
    expect(directorPhrase(' Ура! \r\n\r\n Молодцы! ')).toBe('Ура!\nМолодцы!');
    expect(directorPhrase('1\n2\n3\n4\n5\n6')).toBe('1\n2\n3\n4 5 6');
  });

  test('наряд — только 1 и 2, остальное — первый', () => {
    expect(directorOf({ text: 'Ура', look: 7 as never }).look).toBe(1);
    expect(directorOf('мусор' as never)).toEqual({ text: DIRECTOR_TEXT_DEFAULT, look: 1 });
  });

  test('длина: 160 — можно, 161 — ошибка', () => {
    expect(DIRECTOR_TEXT_MAX).toBe(160);
    expect(directorError('я'.repeat(160))).toBeNull();
    expect(directorError('я'.repeat(161))).toBe('Не длиннее 160 знаков');
    expect(DIRECTOR_TEXT_DEFAULT.length).toBeLessThanOrEqual(160);
  });

  test('подсказка о плане: план меньше 100 %, а на экране — слова о выполнении; пустое поле — фраза по умолчанию', () => {
    expect(planHint('', 96.47)).toBe('План филиала сейчас 96,4 %, а фраза говорит о выполнении плана');
    expect(planHint('Поздравляю, план выполнен!', 50)).toContain('50 %');
    expect(planHint('Мы выполнили план!', 99.99)).toContain('99,9 %');
    expect(planHint('', 100)).toBeNull();
    expect(planHint('Вы большие молодцы!', 50)).toBeNull();
    expect(planHint('Планы на год выполним вместе', 50)).toBeNull();
  });

  test('время на чтение: 4–8 с по длине', () => {
    expect(readMs('Ура!')).toBe(4000);
    expect(readMs('я'.repeat(160))).toBe(8000);
    expect(readMs(DIRECTOR_TEXT_DEFAULT)).toBeGreaterThanOrEqual(4000);
    expect(readMs(DIRECTOR_TEXT_DEFAULT)).toBeLessThan(6000);
  });
});
