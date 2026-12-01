import { DAY_POOL } from './catalog';
import type { Purchase } from './purchase';
import type { DateStr, GroupCode } from './types';

/**
 * Игрушка дня (волна 2а): утром в витрине Круэллы одна редкая игрушка на весь филиал. Выбирает игра — по кругу
 * коллекции с первого дня игры; координатор может заменить на сегодня или завтра. Купить может первая группа;
 * не купили до 18:00 — уходит. Тот же выбор повторяет сервер (`toyOfDay_` в Code.gs) — тест паритета там.
 */
export const DAY_UNTIL = '18:00';
const FIRST_DAY = '2026-12-01';

const daysFrom = (a: DateStr, b: DateStr): number => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

export function toyOfDayItem(date: DateStr, overrides: Readonly<Record<DateStr, number>>): number {
  const over = overrides[date];
  if (over !== undefined && DAY_POOL.includes(over)) return over;
  const n = DAY_POOL.length;
  return DAY_POOL[((daysFrom(FIRST_DAY, date) % n) + n) % n]!;
}

export interface ToyOfDayState {
  item: number;
  /** open — в витрине; bought — купила группа; gone — после 18:00 не купили; rest — выходной */
  status: 'open' | 'bought' | 'gone' | 'rest';
  group: GroupCode | null;
  purchaseId: number | null;
}

export function toyOfDayState(o: {
  purchases: readonly Purchase[];
  date: DateStr;
  /** 'HH:MM' по Москве */
  time: string;
  working: boolean;
  overrides: Readonly<Record<DateStr, number>>;
}): ToyOfDayState {
  const item = toyOfDayItem(o.date, o.overrides);
  const bought = o.purchases
    .filter((p) => p.date === o.date && p.cancelledAt === null && p.shop === 'tree' && DAY_POOL.includes(p.item))
    .sort((a, b) => a.id - b.id)[0];
  if (bought) return { item: bought.item, status: 'bought', group: bought.group, purchaseId: bought.id };
  if (!o.working) return { item, status: 'rest', group: null, purchaseId: null };
  return { item, status: o.time >= DAY_UNTIL ? 'gone' : 'open', group: null, purchaseId: null };
}
