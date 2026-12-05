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

/** Что показывает поляна: до игры, неделя идёт, неделя ждёт итога (не закрыта после понедельника), игра окончена. */
export type GladePhase = 'before' | 'running' | 'awaiting' | 'over';

/** Неделя поляны: самая ранняя неподведённая неделя важнее текущей — без итога мешки не пустеют. */
export function gladeWeek(today: DateStr, closed: SnowSettings['closed']): { week: SnowWeek; phase: GladePhase } {
  const first = SNOW_WEEKS[0]!;
  if (today < first.from) return { week: first, phase: 'before' };
  const waiting = SNOW_WEEKS.find((w) => w.resultsOn <= today && !closed[String(w.n) as WeekKey]);
  if (waiting) return { week: waiting, phase: 'awaiting' };
  const n = snowWeekOf(today);
  if (n !== null) return { week: SNOW_WEEKS.find((w) => w.n === n)!, phase: 'running' };
  return { week: SNOW_WEEKS[SNOW_WEEKS.length - 1]!, phase: 'over' };
}

/** Конфеты недели по группам в порядке GROUPS; `null` — плана нет. */
export function weekCandies(money: readonly MoneyDay[], plans: Partial<Record<GroupCode, number>>, week: SnowWeekN): Record<GroupCode, number | null> {
  const out = {} as Record<GroupCode, number | null>;
  for (const g of GROUPS) out[g] = candies(weekKop(money, g, week), plans[g])?.candies ?? null;
  return out;
}

/** Кадр мешка: 0 пустой, 1 немного (1–29), 2 средний (30–69), 3 полный (70–99), 4 переполненный (100+). */
export type SackStage = 0 | 1 | 2 | 3 | 4;

export function sackStage(n: number | null): SackStage {
  if (!n || n <= 0) return 0;
  if (n < 30) return 1;
  if (n < 70) return 2;
  if (n < 100) return 3;
  return 4;
}

/** Вход для событий поляны: рубли по дням, планы недели и сегодняшние платёжки РГ. */
export interface SnowFeed {
  money: readonly MoneyDay[];
  plans: Partial<Record<GroupCode, number>>;
  entries: readonly { group: GroupCode; at: string; kop: number }[];
}

export interface CandyEvent {
  group: GroupCode;
  from: number;
  to: number;
}

/**
 * Праздник «конфеты упали» — только когда конфеты недели выросли из-за новых платёжек РГ этой недели.
 * Первая загрузка, утренний файл, правка координатора, снятие и смена плана меняют числа молча.
 */
export function snowEvents(prev: SnowFeed | null, next: SnowFeed, week: SnowWeekN): CandyEvent[] {
  if (!prev) return [];
  const key = (x: { group: GroupCode; at: string; kop: number }) => `${x.group}|${x.at}|${x.kop}`;
  const seen = new Map<string, number>();
  for (const x of prev.entries) seen.set(key(x), (seen.get(key(x)) ?? 0) + 1);
  const added = new Map<GroupCode, number>();
  for (const x of next.entries) {
    const k = key(x);
    const left = seen.get(k) ?? 0;
    if (left > 0) { seen.set(k, left - 1); continue; }
    if (x.kop > 0 && snowWeekOf(x.at.slice(0, 10)) === week) added.set(x.group, (added.get(x.group) ?? 0) + x.kop);
  }
  const out: CandyEvent[] = [];
  for (const g of GROUPS) {
    if (!added.get(g)) continue;
    const from = candies(weekKop(prev.money, g, week), prev.plans[g])?.candies ?? 0;
    const to = candies(weekKop(next.money, g, week), next.plans[g])?.candies;
    if (to !== undefined && to > from) out.push({ group: g, from, to });
  }
  return out;
}
