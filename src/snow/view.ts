import { THEME } from '@/admin/theme';
import { serverToday, type Snapshot } from '@/data/api';
import { closedResult, gladeWeek, readClosed, sackStage, weekCandies, type GladePhase, type SackStage, type SnowFeed, type SnowWeekN, type WeekKey } from '@/engine/snow';
import { GROUPS, type GroupCode } from '@/engine/types';

export interface GladeGroupView {
  group: GroupCode;
  /** 'СР1 · Лев' */
  title: string;
  /** 'СР1' — табличка миниатюры */
  short: string;
  /** null — план недели не задан («—» на мешке) */
  candies: number | null;
  stage: SackStage;
  own: boolean;
}

export interface GladeView {
  week: SnowWeekN;
  phase: GladePhase;
  header: string;
  groups: GladeGroupView[];
}

const ddmm = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}`;

/** Что рисовать на поляне по снимку: неделя поляны, заголовок и мешки шести групп в постоянном порядке. */
export function gladeView(s: Snapshot, own: GroupCode | null): GladeView {
  const { week, phase } = gladeWeek(serverToday(s), s.snow?.closed ?? {});
  const header =
    phase === 'before' ? `Игра начнётся ${ddmm(week.from)}`
    : phase === 'over' ? 'Игра окончена — спасибо!'
    : phase === 'awaiting' ? `Неделя ${week.n} · ждём итоги`
    : `Неделя ${week.n} · ${ddmm(week.from)}–${ddmm(week.to)}`;
  const empty = phase === 'before' || phase === 'over';
  const counts = empty ? null : weekCandies(s.money ?? [], s.snow?.plans[String(week.n) as WeekKey] ?? {}, week.n);
  const groups = GROUPS.map((g): GladeGroupView => {
    const candies = counts ? counts[g] : 0;
    return { group: g, title: `${g} · ${THEME[g].species}`, short: g, candies, stage: sackStage(candies), own: g === own };
  });
  return { week: week.n, phase, header, groups };
}

/** Финал подведённой недели: мешки из замороженных чисел, победители и надпись награждения. */
export interface FinalView {
  week: SnowWeekN;
  header: string;
  groups: GladeGroupView[];
  winners: GroupCode[];
  /** «Главная Снегурочка недели — Смурфетта!»; порог не взял никто — null (сразу «Фух!») */
  title: string | null;
}

const andList = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} и ${names.at(-1)}` : names[0] ?? '');

/** Финал недели `week` по снимку; неделя не подведена или итог не читается — null. */
export function finalView(s: Snapshot, week: SnowWeekN, own: GroupCode | null): FinalView | null {
  const c = readClosed(s.snow?.closed ?? {}, week);
  if (!c) return null;
  const r = closedResult(c);
  const groups = GROUPS.map((g): GladeGroupView => {
    const candies = r.byGroup[g].pct === null ? null : r.byGroup[g].candies;
    return { group: g, title: `${g} · ${THEME[g].species}`, short: g, candies, stage: sackStage(candies), own: g === own };
  });
  const title = r.winners.length ? `Главная Снегурочка недели — ${andList(r.winners.map((g) => THEME[g].species))}!` : null;
  return { week, header: `Итоги недели ${week}`, groups, winners: r.winners, title };
}

/** Вход для snowEvents: рубли по дням, планы недели поляны и сегодняшние платёжки РГ. */
export function snowFeed(s: Snapshot, week: SnowWeekN): SnowFeed {
  return { money: s.money ?? [], plans: s.snow?.plans[String(week) as WeekKey] ?? {}, entries: s.paymentEntries ?? [] };
}
