import { groupOn, isVacancy as isVacancyRow, levelOn, normalizeName, type Employee } from '@/engine/staff';
import { GROUPS, type DateStr, type GroupCode } from '@/engine/types';
import type { StaffPatch } from './staffForm';

/**
 * Планы из служебки. Служебка — таблица Excel: шапка («Дата приема», «План, шт.», «План, руб.»), строка группы
 * вида «…_Тверь_СР2_…» с планом группы, под ней люди (номер, ФИО, дата приёма, стаж, план), «Вакансия», итоги внизу.
 * Разбор — по содержимому строк: человек — строка, где ФИО совпало со штатом; строка группы и итоги людьми не становятся.
 * Пишем только тех, кто уже в штате, и под именем из штата: `setStaff` добавил бы незнакомое ФИО новым сотрудником.
 * План группы = итог служебки (решение владельца 30.11): вакансии с планом становятся строками штата «Вакансия СР1-1»
 * (план в плане группы, норм воронки и рейтинга нет — `isVacancy` движка), кого нет в служебке — план 0.
 */

/** Запись `setStaff` от служебки: новой вакансии нужна группа и уровень. */
export type MemoPatch = StaffPatch & { group?: GroupCode };
export const VACANCY_REASON = 'вакансия по служебке';
const vacancyName = (g: GroupCode, i: number) => `Вакансия ${g}-${i}`;

/** Филиал игры: если у групп служебки указан город, группы других городов пропускаются. */
const CITY = 'Тверь';
const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];

export interface MemoColumn { index: number; title: string; count: number; samples: string[] }
export interface MemoPlan { name: string; group: GroupCode; plan: number; was: number | null }
export interface MemoReport {
  /** «с 01 по 31 декабря 2026» из заголовка служебки; не нашли — null */
  period: string | null;
  /** месяц или год периода не совпадает с месяцем игры */
  wrongMonth: boolean;
  /** столбцы правее ФИО, где у людей стоят числа, похожие на план (0…50, до сотых) */
  columns: MemoColumn[];
  /** столбец плана: выбранный или найденный по заголовку «План, шт.»; null — не выбран, планы не пишутся */
  planColumn: number | null;
  /** найденные в штате с планом, в порядке служебки */
  plans: MemoPlan[];
  /** найдены, но в столбце плана пусто */
  noPlan: string[];
  /** у одного человека в служебке разные планы — не пишем */
  conflicts: string[];
  /** ФИО совпало с несколькими в штате */
  ambiguous: string[];
  /** похоже на ФИО, план есть, но в штате нет; `hint` — единственный в штате с той же фамилией */
  unknown: { text: string; hint: string | null }[];
  vacancies: number;
  /** строк под группами другого филиала */
  otherBranch: number;
  /** в штате (не уволен до старта), но в служебке нет: план останется прежним */
  missing: { name: string; group: GroupCode }[];
  /** в служебке под другой группой, чем в штате на старте */
  groupMoved: { name: string; memo: GroupCode; staff: GroupCode }[];
  /** пустых дат приёма заполнится */
  hireFilled: number;
  /** дата приёма в служебке другая, чем в карточке: не трогаем */
  hireDiffers: number;
  /** новичков без даты приёма останется: уровень у них не меняется сам */
  rookiesWithoutDate: number;
  /** новичков, которые с датой из служебки к старту уже опытные (правило 2+2 недели) */
  becomeExperienced: number;
  /** вакансии с планом по группам, в порядке служебки */
  vacancyPlans: { group: GroupCode; plan: number }[];
  /** сколько строк вакансий добавится в штат (остальные уже есть и обновятся) */
  newVacancies: number;
  /** итог группы из строки группы служебки */
  groupTotals: Partial<Record<GroupCode, number>>;
  /** план группы на месяц после записи: люди из служебки + вакансии (кого нет в служебке — 0) */
  ourTotals: Record<GroupCode, number>;
  /** тело `setStaff`: только изменения, ключ — ФИО из штата (у новой вакансии — её имя) */
  patches: MemoPatch[];
}

const cellText = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const words = (s: string): string[] => normalizeName(s).split(' ').filter(Boolean);
const looksLikeName = (s: string): boolean => /^[А-ЯЁ][а-яё-]+(\s+[А-ЯЁ][а-яё.-]*){1,3}$/.test(s);
const isVacancy = (s: string): boolean => /^ваканс/i.test(s);
/** Итог группы: любое число (у группы бывает больше 50). */
const numberOf = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v.trim().replace(',', '.')) : NaN;
  return Number.isFinite(n) ? n : null;
};
const ruNumber = (n: number): string => String(n).replace('.', ',');

/** Серийная дата Excel → `yyyy-MM-dd`, как `excelDate` в `@/import/xlsx` (тот модуль тянет библиотеку xlsx в чанк админки). */
function excelDate(v: number): DateStr | null {
  if (!Number.isFinite(v) || v < 40000 || v >= 60000) return null;
  return new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 86_400_000).toISOString().slice(0, 10);
}

/** Личный план из ячейки: число 0…50, не больше двух знаков после запятой; иначе null. */
function planOf(v: unknown): number | null {
  let n: number;
  if (typeof v === 'number') n = v;
  else if (typeof v === 'string' && /^\d{1,2}([.,]\d{1,2})?$/.test(v.trim())) n = Number(v.trim().replace(',', '.'));
  else return null;
  if (!Number.isFinite(n) || n < 0 || n > 50) return null;
  const r = Math.round(n * 100) / 100;
  return Math.abs(r - n) < 1e-9 ? r : null;
}

/** Дата приёма: серийная дата Excel, «09.12.2025» или «2025-12-09». */
function dateOf(v: unknown): DateStr | null {
  if (typeof v === 'number') return excelDate(v);
  const s = cellText(v);
  const ru = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(s);
  if (ru) return `${ru[3]}-${ru[2]!.padStart(2, '0')}-${ru[1]!.padStart(2, '0')}`;
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
}

/** Строка группы: подпись вида «…_Тверь_СР2_…» → код и подпись; иначе null. */
function groupLabel(row: unknown[]): { code: string; label: string } | null {
  for (const v of row) {
    const s = cellText(v);
    const code = s.includes('_') ? /СР\d+/.exec(s)?.[0] : undefined;
    if (code) return { code, label: s };
  }
  return null;
}

/** Таблица, вставленная из Excel: строки — по переводу строки, ячейки — по табуляции; пустые строки отбрасываются. */
export function rowsFromText(text: string): string[][] {
  return text.split(/\r?\n/).map((line) => line.split('\t').map((c) => c.trim())).filter((cells) => cells.some((c) => c !== ''));
}

export function readMemo(rows: unknown[][], staff: Employee[], opts: { start: DateStr; planColumn?: number | null }): MemoReport {
  const { start } = opts;
  const active = staff.filter((e) => !e.fireDate || e.fireDate >= start);
  // люди — без строк вакансий: вакансии служебки сверяются по номеру в группе, а не по ФИО
  const people = active.filter((e) => !isVacancyRow(e));
  const index = (key: (w: string[]) => string) => {
    const m = new Map<string, Employee[]>();
    for (const e of people) {
      const k = key(words(e.name));
      m.set(k, [...(m.get(k) ?? []), e]);
    }
    return m;
  };
  const byFull = index((w) => w.join(' '));
  const byTwo = index((w) => w.slice(0, 2).join(' '));
  const bySurname = index((w) => w[0] ?? '');

  // ФИО → сотрудники штата: полное совпадение, иначе фамилия + имя
  const find = (s: string): Employee[] => {
    const w = words(s);
    if (w.length < 2 || w.length > 5) return [];
    return byFull.get(w.join(' ')) ?? byTwo.get(w.slice(0, 2).join(' ')) ?? [];
  };

  let period: string | null = null;
  let wrongMonth = false;
  const [startYear, startMonth] = start.split('-');
  for (const row of rows) {
    for (const v of row) {
      const m = /с\s+(\d{1,2})\s+по\s+(\d{1,2})\s+([а-яё]+)\s+(\d{4})/i.exec(cellText(v));
      if (m && period === null) {
        period = `с ${m[1]} по ${m[2]} ${m[3]!.toLowerCase()} ${m[4]}`;
        wrongMonth = m[3]!.toLowerCase() !== MONTHS[Number(startMonth) - 1] || m[4] !== startYear;
      }
    }
  }

  // шапка: первая строка с «План, шт.»; из неё же — столбец даты приёма и подписи столбцов
  let header: unknown[] = [];
  let headerPlan: number | null = null;
  let dateColumn: number | null = null;
  for (const row of rows) {
    const plan = row.findIndex((v) => /план/i.test(cellText(v)) && /шт/i.test(cellText(v)));
    if (plan < 0) continue;
    header = row;
    headerPlan = plan;
    const date = row.findIndex((v) => /дата\s*при[её]м/i.test(cellText(v)));
    dateColumn = date < 0 ? null : date;
    break;
  }
  const planColumn = opts.planColumn === undefined ? headerPlan : opts.planColumn;

  const cityGiven = rows.some((row) => groupLabel(row)?.label.includes(CITY));
  type Entry = { e: Employee; plan: number | null; date: DateStr | null; memoGroup: GroupCode | null };
  const entries: Entry[] = [];
  const unknown: MemoReport['unknown'] = [];
  const ambiguous: string[] = [];
  const columns = new Map<number, MemoColumn>();
  let vacancies = 0;
  const vacancyPlans: MemoReport['vacancyPlans'] = [];
  const groupTotals: MemoReport['groupTotals'] = {};
  let otherBranch = 0;
  let group: GroupCode | null = null;
  let other = false;

  for (const row of rows) {
    const label = groupLabel(row);
    if (label && !row.some((v) => find(cellText(v)).length)) {
      const code = GROUPS.find((g) => g === label.code) ?? null;
      other = code === null || (cityGiven && !label.label.includes(CITY));
      group = other ? null : code;
      const total = planColumn === null ? null : numberOf(row[planColumn]);
      if (group && total !== null) groupTotals[group] = total;
      continue;
    }
    if (row.every((v) => v === '' || v === null || v === undefined)) continue;
    if (other) {
      otherBranch++;
      continue;
    }

    let nameAt = -1;
    let found: Employee[] = [];
    for (let i = 0; i < row.length && nameAt < 0; i++) {
      const hits = find(cellText(row[i]));
      if (hits.length) [nameAt, found] = [i, hits];
    }
    if (nameAt < 0) {
      const at = row.findIndex((v) => looksLikeName(cellText(v)) || isVacancy(cellText(v)));
      if (at < 0) continue;
      const text = cellText(row[at]);
      const plan = planColumn === null ? row.slice(at + 1).some((v) => planOf(v) !== null) : planOf(row[planColumn]) !== null;
      if (isVacancy(text)) {
        vacancies++;
        const p = planColumn === null ? null : planOf(row[planColumn]);
        if (group && p) vacancyPlans.push({ group, plan: p });
      }
      else if (plan && row !== header) {
        const same = bySurname.get(words(text)[0] ?? '') ?? [];
        unknown.push({ text, hint: same.length === 1 ? same[0]!.name : null });
      }
      continue;
    }
    if (found.length > 1 && group) found = found.filter((e) => groupOn(e, start) === group);
    if (found.length !== 1) {
      ambiguous.push(cellText(row[nameAt]));
      continue;
    }

    for (let i = nameAt + 1; i < row.length; i++) {
      const p = planOf(row[i]);
      if (p === null) continue;
      const c = columns.get(i) ?? { index: i, title: cellText(header[i]) || `Столбец ${i + 1}`, count: 0, samples: [] };
      c.count++;
      if (c.samples.length < 5) c.samples.push(ruNumber(p));
      columns.set(i, c);
    }
    entries.push({
      e: found[0]!,
      plan: planColumn === null ? null : planOf(row[planColumn]),
      date: dateColumn === null ? null : dateOf(row[dateColumn]),
      memoGroup: group,
    });
  }

  const plans: MemoPlan[] = [];
  const noPlan: string[] = [];
  const conflicts: string[] = [];
  const groupMoved: MemoReport['groupMoved'] = [];
  const patches: MemoPatch[] = [];
  const filled = new Set<string>();
  let becomeExperienced = 0;
  let hireDiffers = 0;
  const seen = new Set<string>();
  for (const { e } of entries) {
    if (seen.has(e.id)) continue;
    seen.add(e.id);
    const mine = entries.filter((x) => x.e.id === e.id);
    const values = [...new Set(mine.map((x) => x.plan).filter((p): p is number => p !== null))];
    if (values.length > 1) {
      conflicts.push(e.name);
      continue;
    }
    const staffGroup = groupOn(e, start);
    const plan = values[0] ?? null;
    if (plan !== null) plans.push({ name: e.name, group: staffGroup, plan, was: e.paymentPlan ?? null });
    else if (planColumn !== null) noPlan.push(e.name);
    const memoGroup = mine.find((x) => x.memoGroup)?.memoGroup ?? null;
    if (memoGroup && memoGroup !== staffGroup) groupMoved.push({ name: e.name, memo: memoGroup, staff: staffGroup });

    const patch: StaffPatch = { name: e.name };
    if (plan !== null && plan !== (e.paymentPlan ?? null)) patch.paymentPlan = plan;
    const date = mine.find((x) => x.date)?.date ?? null;
    if (date && !e.hireDate) {
      patch.hireDate = date;
      filled.add(e.id);
      if (levelOn(e, start) !== 'experienced' && levelOn({ ...e, hireDate: date }, start) === 'experienced') becomeExperienced++;
    } else if (date && date !== e.hireDate) hireDiffers++;
    if (Object.keys(patch).length > 1) patches.push(patch);
  }

  const missing = people.filter((e) => !seen.has(e.id));
  let newVacancies = 0;
  const ourTotals = Object.fromEntries(GROUPS.map((g) => [g, 0])) as Record<GroupCode, number>;
  if (planColumn !== null) {
    // кого нет в служебке — план 0: их план уже внутри итога группы (решение владельца 30.11). Кроме подсказок к
    // ненайденным ФИО: это, скорее всего, тот же человек с опечаткой — ему план ставят руками, ноль его затёр бы
    const hinted = new Set(unknown.map((u) => u.hint).filter((h): h is string => h !== null));
    for (const e of missing) if (!hinted.has(e.name) && (e.paymentPlan ?? null) !== 0) patches.push({ name: e.name, paymentPlan: 0 });
    for (const g of GROUPS) {
      const mine = vacancyPlans.filter((v) => v.group === g);
      const existing = active.filter((e) => isVacancyRow(e) && e.group === g);
      const named = new Set<string>();
      mine.forEach((v, i) => {
        const name = vacancyName(g, i + 1);
        named.add(normalizeName(name));
        const had = existing.find((e) => normalizeName(e.name) === normalizeName(name));
        if (had) {
          if ((had.paymentPlan ?? null) !== v.plan) patches.push({ name: had.name, paymentPlan: v.plan });
        } else {
          newVacancies++;
          patches.push({ name, group: g, baseLevel: 'experienced', paymentPlan: v.plan, hiddenFromRating: true, hiddenReason: VACANCY_REASON });
        }
      });
      // прошлые вакансии, которых в этой служебке нет, — план 0
      for (const e of existing) if (!named.has(normalizeName(e.name)) && (e.paymentPlan ?? null) !== 0) patches.push({ name: e.name, paymentPlan: 0 });
      ourTotals[g] = Math.round((plans.filter((p) => p.group === g).reduce((s, p) => s + p.plan, 0) + mine.reduce((s, v) => s + v.plan, 0)) * 100) / 100;
    }
  }

  return {
    period,
    wrongMonth,
    columns: [...columns.values()].sort((a, b) => a.index - b.index),
    planColumn,
    plans,
    noPlan,
    conflicts,
    ambiguous,
    unknown,
    vacancies,
    otherBranch,
    missing: missing.map((e) => ({ name: e.name, group: groupOn(e, start) })),
    vacancyPlans,
    newVacancies,
    groupTotals,
    ourTotals,
    groupMoved,
    hireFilled: filled.size,
    hireDiffers,
    rookiesWithoutDate: people.filter((e) => e.baseLevel !== 'experienced' && !e.hireDate && !filled.has(e.id)).length,
    becomeExperienced,
    patches,
  };
}
