import { describe, expect, test } from 'vitest';
import { FINALE_TEXT_DEFAULT, FINALE_TEXT_MAX, finalePhrase, phraseError } from './phrase';

describe('finalePhrase: фраза над четверыми', () => {
  test('пусто, пробелы, нет поля — фраза по умолчанию (слова владельца 17.12)', () => {
    expect(FINALE_TEXT_DEFAULT).toBe('Спасибо вам за этот год! Все отлично потрудились и достигли высоких показателей. До встречи в новом году — с Новым годом!');
    for (const raw of [null, undefined, '', '   \n  ']) expect(finalePhrase(raw)).toBe(FINALE_TEXT_DEFAULT);
  });

  test('пробелы по краям и у строк убираются, Windows-переводы строк — обычные', () => {
    expect(finalePhrase('  Ура  ')).toBe('Ура');
    expect(finalePhrase('Раз  \r\n  два')).toBe('Раз\nдва');
  });

  test('не больше трёх строк: лишние склеиваются с третьей через пробел; пустые строки выброшены', () => {
    expect(finalePhrase('а\nб\n\nв\nг')).toBe('а\nб\nв г');
  });

  test('разметка остаётся текстом — экран ставит textContent', () => {
    expect(finalePhrase('<b>x</b> & "y"')).toBe('<b>x</b> & "y"');
  });

  test('длина: 220 — можно, 221 — ошибка; на экране — не длиннее 220', () => {
    expect(FINALE_TEXT_MAX).toBe(220);
    expect(phraseError('я'.repeat(220))).toBeNull();
    expect(phraseError('я'.repeat(221))).toBe('Не длиннее 220 знаков');
    expect(phraseError('   ')).toBeNull();
    expect(finalePhrase('я'.repeat(300))).toHaveLength(220);
  });
});
