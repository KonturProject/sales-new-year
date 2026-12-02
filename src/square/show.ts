/**
 * Часовой показ (волна 2б, решения владельца 30.11 и 01.12): в рабочий день с 10:00 до 18:00, в первые 10 минут
 * каждого часа — комнаты шести групп по минуте, лавка Круэллы и облёт ёлки. Показ не прерывается ничем.
 */
const FROM_HOUR = 10;
const UNTIL_HOUR = 18;
const WINDOW_MINUTES = 10;

/** Пора ли показ: рабочий день, часы 10…17, минуты 0…9, и в этот час этого дня показа ещё не было. */
export function showDue(nowIso: string, lastShowAt: string | null, working: boolean): boolean {
  if (!working) return false;
  const hour = Number(nowIso.slice(11, 13));
  const minute = Number(nowIso.slice(14, 16));
  if (hour < FROM_HOUR || hour >= UNTIL_HOUR || minute >= WINDOW_MINUTES) return false;
  // дата и час вместе: вчерашний показ в тот же час сегодняшнему не мешает
  return lastShowAt === null || lastShowAt.slice(0, 13) !== nowIso.slice(0, 13);
}
