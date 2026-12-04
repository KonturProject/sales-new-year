import { SNOW_WEEKS, type SnowWeek } from './config';
import { GROUPS, type DateStr, type GroupCode } from './types';

export type SnowWeekN = SnowWeek['n'];
export type WeekKey = '1' | '2' | '3';

/** Рубли группы за день в копейках; `unknown` — сколько оплат дня без суммы (до части 1). */
export interface MoneyDay {
  date: DateStr;
  group: GroupCode;
  kop: number;
  unknown?: number;
}

/** Планы недель в копейках и пороги в процентах; вводятся только в админке. */
export interface SnowSettings {
  plans: Record<WeekKey, Partial<Record<GroupCode, number>>>;
  threshold: Record<WeekKey, number | null>;
  closed: Partial<Record<WeekKey, unknown>>;
}

export function snowWeekOf(date: DateStr): SnowWeekN | null {
  return SNOW_WEEKS.find((w) => w.from <= date && date <= w.to)?.n ?? null;
}

/** Какую неделю показывать в карточке: до игры — первую, после — последнюю. */
export function snowCardWeek(date: DateStr): { week: SnowWeek; phase: 'before' | 'running' | 'over' } {
  const first = SNOW_WEEKS[0]!;
  const last = SNOW_WEEKS[SNOW_WEEKS.length - 1]!;
  if (date < first.from) return { week: first, phase: 'before' };
  const n = snowWeekOf(date);
  if (n === null) return { week: last, phase: 'over' };
  return { week: SNOW_WEEKS.find((w) => w.n === n)!, phase: 'running' };
}

export function weekKop(money: readonly MoneyDay[], group: GroupCode, week: SnowWeekN): number {
  let sum = 0;
  for (const m of money) if (m.group === group && snowWeekOf(m.date) === week) sum += m.kop;
  return sum;
}

/** 1% плана недели = 1 конфета, вниз, без потолка. Плана нет — конфет нет. */
export function candies(kop: number, planKop: number | null | undefined): { pct: number; candies: number } | null {
  if (!planKop || planKop <= 0) return null;
  const pct = (Math.max(0, kop) * 100) / planKop;
  return { pct, candies: Math.floor(pct) };
}

/**
 * Итог недели: среди взявших порог побеждает больше конфет, при равенстве — точный процент,
 * при полном равенстве — все, в порядке GROUPS. Без хотя бы одной конфеты победителя нет.
 */
export function weekResult(
  kopByGroup: Record<GroupCode, number>,
  plans: Partial<Record<GroupCode, number>>,
  thresholdPct: number | null,
): { byGroup: Record<GroupCode, { pct: number | null; candies: number; passed: boolean }>; winners: GroupCode[] } {
  const threshold = thresholdPct ?? 0;
  const byGroup = {} as Record<GroupCode, { pct: number | null; candies: number; passed: boolean }>;
  for (const g of GROUPS) {
    const c = candies(kopByGroup[g] ?? 0, plans[g]);
    byGroup[g] = c ? { pct: c.pct, candies: c.candies, passed: c.pct >= threshold } : { pct: null, candies: 0, passed: false };
  }
  const rivals = GROUPS.filter((g) => byGroup[g].passed && byGroup[g].candies >= 1);
  const best = (a: GroupCode, b: GroupCode) => byGroup[b].candies - byGroup[a].candies || byGroup[b].pct! - byGroup[a].pct!;
  const top = [...rivals].sort(best)[0];
  const winners = top === undefined ? [] : rivals.filter((g) => best(g, top) === 0);
  return { byGroup, winners };
}
