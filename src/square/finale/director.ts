/**
 * Поздравление генерального директора перед салютом (спека финала, раздел 16): фраза в облачке и наряд правятся в
 * админке, хранятся на сервере (`finaleDirector`). Подпись — роль, без имени. Чистые функции.
 */
import type { Look } from './looks';

export interface DirectorSaid { text: string; look: Look }

export const DIRECTOR_TEXT_MAX = 160;
export const DIRECTOR_TEXT_DEFAULT = 'Поздравляю с выполнением плана, ребята!\nВы большие молодцы!';
export const DIRECTOR_LOOK_TITLE: Record<Look, string> = { 1: 'Шуба', 2: 'Худи' };
const MAX_LINES = 4;

/** Ошибка для поля в админке; пусто — можно (будет фраза по умолчанию). */
export function directorError(raw: string): string | null {
  return raw.trim().length > DIRECTOR_TEXT_MAX ? `Не длиннее ${DIRECTOR_TEXT_MAX} знаков` : null;
}

/** Что показать в облачке: строки без пробелов по краям, без пустых, не больше четырёх (лишние — к последней). */
export function directorPhrase(raw: string | null | undefined): string {
  const lines = (typeof raw === 'string' ? raw : '').replace(/\r\n?/g, '\n').split('\n').map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return DIRECTOR_TEXT_DEFAULT;
  const kept = lines.length > MAX_LINES ? [...lines.slice(0, MAX_LINES - 1), lines.slice(MAX_LINES - 1).join(' ')] : lines;
  return kept.join('\n').slice(0, DIRECTOR_TEXT_MAX);
}

/** Снимок или черновик → что показать: старый сервер, пусто, мусор — фраза и наряд по умолчанию. */
export function directorOf(v: { text?: unknown; look?: unknown } | null | undefined): DirectorSaid {
  const src = v && typeof v === 'object' ? v : {};
  return { text: directorPhrase(typeof src.text === 'string' ? src.text : null), look: src.look === 2 ? 2 : 1 };
}

/** Проценты вниз до десятых, с запятой: как в итоге филиала. */
const pct = (p: number) => String(Math.floor(p * 10 + 1e-9) / 10).replace('.', ',');

/** Подсказка в админке: на экране слова о выполнении плана (и по умолчанию тоже), а план филиала меньше 100 %. */
export function planHint(raw: string, percent: number): string | null {
  const text = directorPhrase(raw);
  const aboutPlan = /выполн/i.test(text) && /(^|[^а-яё])план(а|у|ом|е)?([^а-яё]|$)/i.test(text);
  return aboutPlan && percent < 100 ? `План филиала сейчас ${pct(percent)} %, а фраза говорит о выполнении плана` : null;
}

/** Сколько держать облачко, мс: 2 с + 55 мс на знак, от 4 до 8 с. */
export const readMs = (text: string): number => Math.min(8000, Math.max(4000, 2000 + text.length * 55));
