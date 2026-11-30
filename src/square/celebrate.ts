import type { GroupCode } from '@/engine/types';

/**
 * Поздравления с платёжкой (замечание РГ 30.11): соседи поздравляют, один случайный маскот приходит к домику
 * продавшей группы и кружится с ней за ручки. Нет новой платёжки 30 минут — приходит следующий случайный.
 * Хоровода вокруг ёлки нет.
 */
export const REPEAT_MS = 30 * 60 * 1000;
/** После этого часа по Москве поздравления не продолжаются: рабочий день кончился. */
const UNTIL = '18:00';

export const CHEER_LINES = ['Поздравляем!', 'Ура, {name}!', 'Так держать!', 'Молодцы!', 'Браво, {name}!', 'Вот это да!'] as const;

export const cheerLine = (seed: number, name: string): string =>
  CHEER_LINES[Math.abs(Math.trunc(seed)) % CHEER_LINES.length]!.replace('{name}', name);

/** Случайная группа из `all`, кроме `exclude`; некого — null. */
export function pickOther(all: readonly GroupCode[], exclude: readonly GroupCode[], rnd: () => number): GroupCode | null {
  const free = all.filter((g) => !exclude.includes(g));
  return free.length ? free[Math.min(free.length - 1, Math.floor(rnd() * free.length))]! : null;
}

/** Пора ли следующему гостю: прошло 30 минут с последней платёжки и с прошлого визита, тот же день, до 18:00. */
export function repeatDue(o: { saleAt: number | null; visitAt: number | null; now: string }): boolean {
  if (o.saleAt === null) return false;
  const now = Date.parse(o.now);
  const day = (ms: number) => new Date(ms + 3 * 3600_000).toISOString().slice(0, 10);
  if (day(o.saleAt) !== o.now.slice(0, 10) || o.now.slice(11, 16) >= UNTIL) return false;
  return now - Math.max(o.saleAt, o.visitAt ?? o.saleAt) >= REPEAT_MS;
}
