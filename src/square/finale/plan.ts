/**
 * План церемонии финала (спека финала, раздел 5): из итога `FinaleResult` — шаги с длительностями и музыкой, лучшие по
 * кругу площади, номинации с пояснениями, последняя гирлянда, звезда и размер салюта. Чистые функции.
 */
import type { FinaleResult, NominationId } from '@/engine/finale';
import { plural } from '@/engine/format';
import { GROUPS, type GroupCode } from '@/engine/types';
import { GROUP_STYLE } from '../layout';

export type ActId = 'night' | 'branch' | 'best' | 'grinch' | 'nominations' | 'star' | 'people' | 'bow';
export interface Act { id: ActId; ms: number; music: 1 | 2 | 3 }

export interface CeremonyPlan {
  acts: Act[];
  /** по кругу площади, без групп без оплат */
  best: { group: GroupCode; names: string[]; value: number }[];
  /** гирлянда последней недели: её победители, без победителей — все шесть цветов */
  lastGarland: { n: number; colors: GroupCode[] };
  nominations: { id: NominationId; title: string; note: string; groups: GroupCode[] }[];
  /** кто надевает звезду; пусто — звезда загорается сама */
  star: GroupCode[];
  /** ёлка полная — большой салют и сияние */
  bigSalute: boolean;
}

/** Лучшие — по кругу площади: слева сверху вниз, справа снизу вверх. */
export const BEST_ORDER: readonly GroupCode[] = ['СР1', 'СР2', 'СР6', 'СР9', 'СР5', 'СР3'];

/** Длительности шагов, мс (спека: всего ≈ 3 мин). */
export const ACT_MS = { night: 20_000, branch: 15_000, bestIntro: 5_000, bestEach: 5_000, grinch: 20_000, nominationEach: 7_000, star: 25_000, people: 30_000, bow: 12_000 } as const;

export const NOMINATION_NOTE: Record<NominationId, string> = {
  plan: 'больше всех процент плана оплат',
  toys: 'больше всех игрушек на ёлке',
  house: 'больше всех вещей в домике',
  long: 'лучший процент счетов 20+',
  quality: 'лучший процент счетов 6+',
  week: 'самая сильная неделя декабря',
  team: 'вместе до конца — спасибо!',
};

const NBSP = ' ';
const thousands = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
/** Проценты вниз до десятых, с запятой: 96,4; целое — без «,0». */
const pct = (p: number) => String(Math.floor(p * 10 + 1e-9) / 10).replace('.', ',');
const both = (list: readonly string[]) => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} и ${list.at(-1)}`);
const PAYMENTS: [string, string, string] = ['оплата', 'оплаты', 'оплат'];

/** Итог филиала; `k` — доля для набегающих чисел (0…1): оплаты и игрушки округляются, процент — вниз до десятых. */
export function branchLine(b: FinaleResult['branch'], k = 1): string {
  const paid = Math.round(b.paid * k);
  const toys = Math.round(b.toys * k);
  return `Вместе за декабрь — ${thousands(paid)}${NBSP}${plural(paid, PAYMENTS)} · ${pct(b.percent * k)}${NBSP}%${NBSP}плана · ${toys}${NBSP}${plural(toys, ['игрушка', 'игрушки', 'игрушек'])} на ёлке`;
}

/** «СР1 · Лев — лучший результат группы: Иванова А., 23 оплаты»; ничья — «… и …, по 11 оплат». Число со словом — через неразрывный пробел. */
export function bestLine(group: GroupCode, names: readonly string[], value: number): string {
  const head = `${group} · ${GROUP_STYLE[group].name} — лучший результат группы: ${both(names)}, `;
  if (names.length < 2) return `${head}${value}${NBSP}${plural(value, PAYMENTS)}`;
  // «по» + число: по 1 оплате (21, 31…), по 2 оплаты, по 11 оплат
  const one = value % 10 === 1 && value % 100 !== 11;
  return `${head}по${NBSP}${value}${NBSP}${one ? 'оплате' : plural(value, PAYMENTS)}`;
}

/** Звезда (спека 14.4): кто надевает и почему — только процент победителя; общая победа — всем. Нет победителя — `who: null`. */
export function starLines(star: readonly GroupCode[], percents: Record<GroupCode, number>): { who: string | null; common: string } {
  const common = 'Звезда горит на нашей ёлке — это общая победа. Спасибо всем, кто старался весь декабрь!';
  const label = (g: GroupCode) => `${g} · ${GROUP_STYLE[g].name}`;
  const first = star[0];
  if (first === undefined) return { who: null, common };
  const p = `${pct(percents[first])}${NBSP}%`;
  if (star.length === 1) return { who: `Звезду надевает ${label(first)} — лучший процент плана: ${p}`, common };
  return { who: `Звезду надевают ${both(star.map(label))} — по${NBSP}${p} плана`, common };
}

/** Сколько подскоков радости (≈1,1 с каждый), чтобы надпись успели прочитать: 14 знаков на подскок, от 5 до 9. */
export const readHops = (text: string): number => Math.min(9, Math.max(5, Math.round(text.length / 14)));

/** Гринч в церемонии (спека 14.3): без грусти. */
export const GRINCH_LINE = { returned: 'Гринч вернул игрушки — праздник!', gift: 'Гринч дарит площади праздник!' } as const;

export function ceremonyPlan(r: FinaleResult, o: { names: (id: string) => string; lastWeek: { n: number; winners: readonly GroupCode[] } }): CeremonyPlan {
  const best = BEST_ORDER.filter((g) => r.best[g].value > 0 && r.best[g].employeeIds.length)
    .map((g) => ({ group: g, names: r.best[g].employeeIds.map(o.names), value: r.best[g].value }));
  const nominations = r.nominations.map((n) => ({ id: n.id, title: n.title, note: NOMINATION_NOTE[n.id], groups: [...n.groups] }));
  const acts: Act[] = [
    { id: 'night', ms: ACT_MS.night, music: 1 },
    { id: 'branch', ms: ACT_MS.branch, music: 1 },
    ...(best.length ? [{ id: 'best' as const, ms: ACT_MS.bestIntro + ACT_MS.bestEach * best.length, music: 1 as const }] : []),
    { id: 'grinch', ms: ACT_MS.grinch, music: 1 },
    { id: 'nominations', ms: ACT_MS.nominationEach * nominations.length, music: 2 },
    { id: 'star', ms: ACT_MS.star, music: 3 },
    { id: 'people', ms: ACT_MS.people, music: 3 },
    { id: 'bow', ms: ACT_MS.bow, music: 3 },
  ];
  return {
    acts,
    best,
    lastGarland: { n: o.lastWeek.n, colors: o.lastWeek.winners.length ? [...o.lastWeek.winners] : [...GROUPS] },
    nominations,
    star: [...r.winners],
    bigSalute: r.branch.treeFull,
  };
}
