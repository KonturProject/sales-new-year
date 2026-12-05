import { THEME } from '@/admin/theme';
import { serverToday, type Snapshot } from '@/data/api';
import { SNOW_WEEKS } from '@/engine/config';
import { formatRub } from '@/engine/format';
import { weekKop, weekResult, type SnowWeekN, type WeekKey } from '@/engine/snow';
import { GROUPS, type DateStr, type GroupCode } from '@/engine/types';

export interface ResultsRow {
  group: GroupCode;
  title: string;
  fact: string;
  plan: string;
  pct: string;
  candies: string;
  threshold: string;
}

const title = (g: GroupCode) => `${g} · ${THEME[g].species}`;

/** Недели, которые уже начались, — вкладки «Итогов недели». */
export function startedWeeks(today: DateStr): SnowWeekN[] {
  return SNOW_WEEKS.filter((w) => w.from <= today).map((w) => w.n);
}

/**
 * «Итоги недели» для руководства: строки в постоянном порядке групп (мест и сортировки нет), впереди — только пока
 * неделя идёт или ждёт итога. Без плана — «—» во всех числах.
 */
export function resultsTable(s: Snapshot, week: SnowWeekN): { rows: ResultsRow[]; leader: string | null; updated: string } {
  const key = String(week) as WeekKey;
  const plans = s.snow?.plans[key] ?? {};
  const thresholdPct = s.snow?.threshold[key] ?? null;
  const money = s.money ?? [];
  const kop = Object.fromEntries(GROUPS.map((g) => [g, weekKop(money, g, week)])) as Record<GroupCode, number>;
  const result = weekResult(kop, plans, thresholdPct);
  const rows = GROUPS.map((g): ResultsRow => {
    const r = result.byGroup[g];
    if (r.pct === null) return { group: g, title: title(g), fact: '—', plan: '—', pct: '—', candies: '—', threshold: '—' };
    return {
      group: g, title: title(g), fact: formatRub(kop[g]), plan: formatRub(plans[g]!), pct: `${Math.floor(r.pct)}%`, candies: String(r.candies),
      threshold: `порог ${thresholdPct ?? 0}% — ${r.passed ? 'взят' : 'не взят'}`,
    };
  });
  const w = SNOW_WEEKS.find((x) => x.n === week)!;
  const today = serverToday(s);
  const live = w.from <= today && !s.snow?.closed[key];
  const leader = !live ? null
    : result.winners.length ? `Сейчас впереди: ${result.winners.map(title).join(', ')}`
    : 'Сейчас впереди: никого — порог пока не взят';
  return { rows, leader, updated: `Обновлено в ${s.serverNow.slice(11, 16)}` };
}
