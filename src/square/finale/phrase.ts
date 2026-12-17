/**
 * Фраза над четверыми в конце церемонии (спека финала, разделы 5 и 7): правится в админке, хранится на сервере
 * (`finaleText`), пусто — слова владельца 17.12. На экране — текстом (`textContent`), до трёх строк.
 */
export const FINALE_TEXT_MAX = 220;
export const FINALE_TEXT_DEFAULT = 'Спасибо вам за этот год! Все отлично потрудились и достигли высоких показателей. До встречи в новом году — с Новым годом!';
const MAX_LINES = 3;

/** Ошибка для поля в админке; пусто — можно (будет фраза по умолчанию). */
export function phraseError(raw: string): string | null {
  return raw.trim().length > FINALE_TEXT_MAX ? `Не длиннее ${FINALE_TEXT_MAX} знаков` : null;
}

/** Что показать: строки без пробелов по краям, без пустых, не больше трёх (лишние — к третьей через пробел). */
export function finalePhrase(raw: string | null | undefined): string {
  const lines = (raw ?? '').replace(/\r\n?/g, '\n').split('\n').map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return FINALE_TEXT_DEFAULT;
  const kept = lines.length > MAX_LINES ? [...lines.slice(0, MAX_LINES - 1), lines.slice(MAX_LINES - 1).join(' ')] : lines;
  return kept.join('\n').slice(0, FINALE_TEXT_MAX);
}
