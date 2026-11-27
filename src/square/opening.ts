import type { DateStr } from '@/engine/types';

/** Окно сцены открытия первого дня: с 10:00 до 10:30 по часам сервера. Опоздавший экран открывается без сцены. */
const FROM = '10:00';
const TO = '10:30';

/** Пора ли показать сцену открытия: первый день игры, окно 10:00–10:30, на этом экране сегодня ещё не показана. */
export function openingDue(nowIso: string, startDate: DateStr, shownOn: DateStr | null): boolean {
  if (nowIso.slice(0, 10) !== startDate || shownOn === startDate) return false;
  const hhmm = nowIso.slice(11, 16);
  return hhmm >= FROM && hhmm <= TO;
}
