import type { Snapshot } from '@/data/api';
import { addDays, prevWorkingDay } from '@/engine/calendar';
import type { Config } from '@/engine/config';
import { uniqueInvoices } from '@/engine/ranking';
import { formatRub } from '@/engine/format';
import { normalizeName, type Employee } from '@/engine/staff';
import { GROUPS, type DateStr, type GroupCode } from '@/engine/types';
import type { ParsedFunnel, FunnelRow } from '@/import/funnel';
import type { BadAmount, ImportedPayment, SkippedRow } from '@/import/payments';

export interface PaymentsPlan {
  from: DateStr;
  to: DateStr;
  rows: ImportedPayment[];
  /** оплаты файла вне периода загрузки (сегодня и позже, «хвост» до старта игры): на сервер не уходят */
  dropped: number;
}

/** «в строках 7, 9» / «в строке 7» / «в строках 1, …, 10 и ещё 2». */
function rowsText(rows: number[]): string {
  const shown = rows.slice(0, 10).join(', ');
  const more = rows.length > 10 ? ` и ещё ${rows.length - 10}` : '';
  return `${rows.length === 1 ? 'в строке' : 'в строках'} ${shown}${more}`;
}

/**
 * Период загрузки оплат: от старта игры (или первой даты файла) до вчера (или последней даты файла).
 * Сервер принимает только дни строго до своего «сегодня», поэтому `today` — `serverToday(snapshot)` (R23).
 * Засчитываемая строка с непонятной «Суммой» запрещает загрузку всего файла (решение владельца 04.12), если в период
 * попадает её дата или её счёт: позиция другого дня у счёта из периода иначе ушла бы в его сумму как 0 ₽.
 */
export function planPaymentsImport(
  parsed: { rows: ImportedPayment[]; badAmounts?: BadAmount[] },
  { today, startDate }: { today: DateStr; startDate: DateStr },
): PaymentsPlan | { error: string } {
  const first = parsed.rows[0]?.date;
  const last = parsed.rows.at(-1)?.date;
  if (first === undefined || last === undefined) return { error: 'В файле нет оплат' };
  const yesterday = addDays(today, -1);
  const from = first > startDate ? first : startDate;
  const to = last < yesterday ? last : yesterday;
  if (from > to) return { error: 'В файле нет оплат за прошедшие дни игры' };
  const rows = parsed.rows.filter((r) => r.date >= from && r.date <= to);
  const inPeriod = new Set(rows.map((r) => r.invoice));
  const bad = (parsed.badAmounts ?? [])
    .filter((b) => (b.date >= from && b.date <= to) || inPeriod.has(b.invoice))
    .map((b) => b.row)
    .sort((a, b) => a - b);
  if (bad.length) {
    return { error: `Загрузить нельзя: ${rowsText(bad)} «Сумма» непонятная. Исправьте её в файле целой строкой, без пробелов (12500 или 12500,50), и загрузите файл снова.` };
  }
  return { from, to, rows, dropped: parsed.rows.length - rows.length };
}

/**
 * Строки превью оплат: счета по группам (как их посчитает экран: повтор счёта — одна оплата) и авторы, которых нет
 * в штате: их оплаты идут группе, но в рейтинг не попадают.
 */
const SKIP_TITLE: Record<SkippedRow['reason'], string> = {
  academyBonus: 'бонус Академии 30 ₽',
  unknownGroup: 'группа не из шести',
  noInvoice: 'без номера счёта',
  badDate: 'непонятная дата',
};

/** «Не засчитано в файле: N (бонус Академии 30 ₽ — 2, повтор счёта — 1)»: причины по убыванию числа строк. */
export function skippedText(skipped: SkippedRow[]): string {
  const count = new Map<SkippedRow['reason'], number>();
  for (const s of skipped) count.set(s.reason, (count.get(s.reason) ?? 0) + 1);
  const parts = [...count].sort((a, b) => b[1] - a[1]).map(([r, n]) => `${SKIP_TITLE[r]} — ${n}`);
  return `Не засчитано в файле: ${skipped.length}${parts.length ? ` (${parts.join(', ')})` : ''}`;
}

export function paymentsSummary(rows: ImportedPayment[], staff: Employee[]): string[] {
  const known = new Set(staff.map((e) => normalizeName(e.name)));
  const byGroup = Object.fromEntries(GROUPS.map((g) => [g, 0])) as Record<GroupCode, number>;
  const kopByGroup = Object.fromEntries(GROUPS.map((g) => [g, 0])) as Record<GroupCode, number>;
  const unmatched = new Map<string, string>();
  const unique = uniqueInvoices(rows, (p) => normalizeName(p.author));
  let matched = 0;
  for (const r of unique) {
    if (r.group in byGroup) {
      byGroup[r.group]++;
      kopByGroup[r.group] += r.amount;
    }
    const key = normalizeName(r.author);
    if (known.has(key)) matched++;
    else unmatched.set(key, r.author.trim().replace(/\s+/g, ' '));
  }
  const lines = [
    `По группам: ${GROUPS.map((g) => `${g} ${byGroup[g]}`).join(' · ')}`,
    `Рубли по группам: ${GROUPS.map((g) => `${g} ${formatRub(kopByGroup[g])}`).join(' · ')}`,
    `Привязано к сотрудникам: ${matched} из ${unique.length} оплат`,
  ];
  if (unmatched.size) {
    const names = [...unmatched.values()].sort((a, b) => a.localeCompare(b, 'ru'));
    lines.push(`Авторы не найдены в штате (${names.length}): ${names.join('; ')}. Их оплаты идут группе, но не в рейтинг: проверьте ФИО во вкладке «Сотрудники».`);
  }
  return lines;
}

export interface FunnelPlan {
  through: DateStr;
  rows: FunnelRow[];
  newStaff: { name: string; group: GroupCode }[];
  /** сотрудники вне шести групп: по данным парсера, на сервер не уходят */
  outside: number;
  /** строки файла позже `through`: на сервер не уходят */
  dropped: number;
  /** за `through` у всех нули: похоже, выгрузка сделана до обновления CRM */
  zeroThrough: boolean;
}

/** Первая загрузка воронки (дней игры до сегодняшнего в файле нет): из файла берётся только штат. */
export interface StaffOnlyPlan {
  staffOnly: true;
  /** разных сотрудников шести групп в файле */
  inFile: number;
  newStaff: FunnelPlan['newStaff'];
  outside: number;
}

/**
 * Данные воронки «по» предыдущий рабочий день, но не позже последней даты файла.
 * ФИО, которых нет в штате, возвращаются в `newStaff`: сервер отклоняет файл с неизвестным ФИО целиком.
 * В первый день игры (02.11: «вчера» игры ещё нет) файл даёт только штат; позже файл без дней игры — ошибка.
 */
export function planFunnelImport(
  parsed: ParsedFunnel,
  staff: Employee[],
  { today, config }: { today: DateStr; config: Config },
): FunnelPlan | StaffOnlyPlan | { error: string } {
  const known = new Set(staff.map((e) => normalizeName(e.name)));
  const newStaff: FunnelPlan['newStaff'] = [];
  for (const e of parsed.employees) {
    const key = normalizeName(e.name);
    if (known.has(key)) continue;
    known.add(key);
    newStaff.push({ name: e.name, group: e.group });
  }
  const previous = prevWorkingDay(today, config);
  if (previous === null) {
    if (!parsed.employees.length) return { error: 'В файле нет сотрудников шести групп' };
    if (!newStaff.length) return { error: 'Все сотрудники из файла уже в штате; показатели воронки загружаются со следующего рабочего дня' };
    const inFile = new Set(parsed.employees.map((e) => normalizeName(e.name))).size;
    return { staffOnly: true, inFile, newStaff, outside: parsed.outside };
  }
  if (parsed.lastDate === null) return { error: 'В файле нет дней игры до сегодняшнего' };
  const through = parsed.lastDate < previous ? parsed.lastDate : previous;
  if (through < config.startDate) return { error: 'В файле нет дней игры до сегодняшнего' };
  const rows = parsed.rows.filter((r) => r.date <= through);
  const zeroThrough = rows.filter((r) => r.date === through).every((r) => !r.quality && !r.long);
  return { through, rows, newStaff, outside: parsed.outside, dropped: parsed.rows.length - rows.length, zeroThrough };
}

/** «Фамилия И.» из полного ФИО, одно слово остаётся как есть (так же, как `defaultShortName_` сервера). */
function shortNameOf(name: string): string {
  const parts = name.split(' ');
  return parts.length > 1 ? `${parts[0]} ${parts[1].charAt(0).toUpperCase()}.` : name;
}

/** Id сотрудника, которого файл добавит в штат: настоящий id выдаст сервер, до загрузки он `new:<n>`. */
const newId = (n: number) => `new:${n}`;

/**
 * Снимок «как будто файл воронки уже загружен»: зеркало `setStaff` (новые сотрудники в конце штата, опытные, в группе из
 * файла, без дат и без личного плана) и `importFunnel` сервера (строки файла заменяют загруженные по паре «сотрудник, день»; `funnelThrough`
 * становится `through`, даже если он раньше прежнего). Исходный снимок не меняется: на него завязан кэш фактов.
 * Совпадение с `Code.gs` проверяет apps-script/test/import-parity.test.mjs.
 */
export function withFunnelImport(s: Snapshot, plan: FunnelPlan): Snapshot {
  const added: Employee[] = [];
  const seen = new Set(s.staff.map((e) => normalizeName(e.name)));
  for (const p of plan.newStaff) {
    const name = p.name.trim().replace(/\s+/g, ' ');
    // Расхождение с сервером намеренное: он переписал бы группу у того, кто уже в штате, и отклонил бы повтор ФИО в списке.
    // planFunnelImport присылает только неизвестных и без повторов, так что здесь эта ветка недостижима.
    if (seen.has(normalizeName(name))) continue;
    seen.add(normalizeName(name));
    added.push({
      id: newId(added.length + 1), name, shortName: shortNameOf(name), group: p.group, hireDate: null, fireDate: null,
      baseLevel: 'experienced', hiddenFromRating: false, transfers: [], paymentPlan: null,
    });
  }
  const staff = [...s.staff, ...added];
  const idByName = new Map(staff.map((e) => [normalizeName(e.name), e.id]));
  const merged = new Map(s.funnel.map((f) => [`${f.employeeId}|${f.date}`, f]));
  for (const r of plan.rows) {
    const employeeId = idByName.get(normalizeName(r.name));
    // Неизвестное ФИО сервер отклонил бы весь файл, зеркало строку пропускает: planFunnelImport кладёт каждого неизвестного
    // в newStaff, поэтому у строк его плана имя всегда известно. Дни позже through сервер отбрасывает (ignored), зеркало тоже.
    if (employeeId === undefined || r.date > plan.through) continue;
    merged.set(`${employeeId}|${r.date}`, { employeeId, date: r.date, quality: r.quality, long: r.long });
  }
  return { ...s, staff, funnel: [...merged.values()], funnelThrough: plan.through };
}

/**
 * Снимок «как будто файл оплат уже загружен»: зеркало `importPayments` сервера. Оплаты и предварительные числа периода
 * заменяются, `paymentsImportedThrough` — максимум прежнего и конца периода. Исходный снимок не меняется.
 */
export function withPaymentsImport(s: Snapshot, plan: PaymentsPlan): Snapshot {
  const inPeriod = (date: DateStr) => date >= plan.from && date <= plan.to;
  const incoming = plan.rows
    .filter((r) => inPeriod(r.date))
    .map((r) => ({ date: r.date, group: r.group, author: r.author.trim(), invoice: r.invoice.trim() }));
  const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  const payments = [...s.payments.filter((r) => !inPeriod(r.date)), ...incoming]
    .sort((a, b) => cmp(a.date, b.date) || cmp(a.invoice, b.invoice) || cmp(a.group, b.group) || cmp(a.author, b.author));
  const previous = s.paymentsImportedThrough;
  return {
    ...s,
    payments,
    provisional: s.provisional.filter((r) => !inPeriod(r.date)),
    paymentsImportedThrough: previous !== null && previous > plan.to ? previous : plan.to,
  };
}
