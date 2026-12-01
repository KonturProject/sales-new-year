import type { Purchase } from '@/engine/purchase';
import type { Hung } from '@/engine/tree';

/**
 * Облёт ёлки (волна 2а, просьба владельца 30.11): в рабочий день с 10:00 до 18:00 по Москве, раз в час, начиная с
 * 30-й минуты, камера проходит ярусы снизу вверх и останавливается у именных игрушек со свитком «Фамилия И.» и запиской.
 */
const FROM_HOUR = 10;
const UNTIL_HOUR = 18;
const FROM_MINUTE = 30;

/** Пора ли облёт: рабочий день, 10:30–17:59, и в этот час этого дня облёта ещё не было. */
export function tourDue(nowIso: string, lastTourAt: string | null, working: boolean): boolean {
  if (!working) return false;
  const hour = Number(nowIso.slice(11, 13));
  const minute = Number(nowIso.slice(14, 16));
  if (hour < FROM_HOUR || hour >= UNTIL_HOUR || minute < FROM_MINUTE) return false;
  // дата и час вместе: вчерашний облёт в тот же час сегодняшнему не мешает
  return lastTourAt === null || lastTourAt.slice(0, 13) !== nowIso.slice(0, 13);
}

/** Какие именные игрушки показать: сначала с записками, внутри — новые раньше; не больше `n`. */
export function tourPicks(hung: readonly Hung[], purchases: readonly Purchase[], n = 5): number[] {
  const noted = new Set(purchases.filter((p) => (p.note ?? '').trim() !== '').map((p) => p.id));
  return hung
    .filter((h) => h.employeeId !== null)
    .sort((a, b) => Number(noted.has(b.purchaseId)) - Number(noted.has(a.purchaseId)) || b.purchaseId - a.purchaseId)
    .slice(0, n)
    .map((h) => h.purchaseId);
}
