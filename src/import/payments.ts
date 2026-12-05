import { uniqueInvoices } from '@/engine/ranking';
import { parseRub } from '@/engine/format';
import { normalizeName } from '@/engine/staff';
import type { DateStr, GroupCode } from '@/engine/types';
import { excelDate, groupOf, readGrid, text } from './xlsx';

/** Оплата из выгрузки «Детальные данные по оплаченным счетам»; `amount` — сумма засчитанных позиций счёта в копейках. */
export interface ImportedPayment {
  date: DateStr;
  group: GroupCode;
  author: string;
  invoice: string;
  amount: number;
}

/** Оплата в снимке: число ёлки; рубли идут отдельно (`Snapshot.money`). */
export type PaymentFact = Omit<ImportedPayment, 'amount'>;

/**
 * Засчитываемая строка с непонятной «Суммой»: файл не загружается, если в период попадает её дата или её счёт
 * (счёт засчитывается по самой ранней позиции) — решение владельца 04.12.
 */
export interface BadAmount {
  row: number;
  date: DateStr;
  invoice: string;
}

export interface SkippedRow {
  /** номер строки в Excel, с единицы */
  row: number;
  reason: 'academyBonus' | 'unknownGroup' | 'noInvoice' | 'badDate';
}

/** Бонусный счёт Академии: позиция с этим продуктом и ровно этой суммой (в копейках) оплатой не считается. */
const ACADEMY = { product: 'Академия', kop: 3000 } as const;

const COLUMNS = {
  invoice: '№ счета',
  date: 'Дата оплаты',
  group: 'Группа',
  author: 'Автор',
  amount: 'Сумма',
  product: 'Тип головного продукта',
} as const;

/** «Сумма» ячейки в копейках: число Excel годно всегда (если не отрицательное), текст — только целой строкой. */
function kopOf(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) && v >= 0 ? Math.round(v * 100) : null;
  return typeof v === 'string' ? parseRub(v) : null;
}

const isAcademyBonus = (product: unknown, kop: number | null): boolean =>
  kop === ACADEMY.kop && normalizeName(text(product)) === normalizeName(ACADEMY.product);

/** Колонки находятся по тексту заголовка, строка заголовка — первая с «№ счета»; без неё файл не наш. */
function locateColumns(grid: unknown[][]): { header: number; col: Record<keyof typeof COLUMNS, number> } {
  const key = (v: unknown) => normalizeName(text(v));
  const header = grid.findIndex((r) => r.some((c) => key(c) === key(COLUMNS.invoice)));
  if (header < 0) throw new Error(`Не найдена колонка «${COLUMNS.invoice}»`);
  const col = {} as Record<keyof typeof COLUMNS, number>;
  for (const name of Object.keys(COLUMNS) as (keyof typeof COLUMNS)[]) {
    col[name] = grid[header]!.findIndex((c) => key(c) === key(COLUMNS[name]));
    if (col[name] < 0) throw new Error(`Не найдена колонка «${COLUMNS[name]}»`);
  }
  return { header, col };
}

/**
 * Разбор выгрузки оплат. Оплата = уникальный «№ счета»; бонусные позиции Академии (продукт «Академия», ровно 30 ₽),
 * строки вне шести групп, без номера счёта (итоговая строка) или с непонятной датой отбрасываются и перечисляются
 * в `skipped`. Позиции одного счёта складываются в `amount`; дату, группу и автора даёт строка с самой ранней датой,
 * при равной — с меньшим нормализованным ФИО, поэтому порядок строк в файле не влияет на результат.
 * Засчитываемые строки с непонятной «Суммой» перечисляются в `badAmounts`.
 */
export function parsePaymentsGrid(grid: unknown[][]): { rows: ImportedPayment[]; skipped: SkippedRow[]; badAmounts: BadAmount[] } {
  if (grid.every((r) => r.every((c) => text(c) === ''))) return { rows: [], skipped: [], badAmounts: [] };
  const { header, col } = locateColumns(grid);
  const skipped: SkippedRow[] = [];
  const kept: (PaymentFact & { row: number; kop: number | null })[] = [];
  for (let i = header + 1; i < grid.length; i++) {
    const r = grid[i]!;
    if (r.every((c) => text(c) === '')) continue;
    const row = i + 1;
    const invoice = text(r[col.invoice]);
    const date = excelDate(r[col.date]);
    const group = groupOf(r[col.group]);
    if (invoice === '') skipped.push({ row, reason: 'noInvoice' });
    else if (date === null) skipped.push({ row, reason: 'badDate' });
    else if (group === null) skipped.push({ row, reason: 'unknownGroup' });
    else {
      const kop = kopOf(r[col.amount]);
      if (isAcademyBonus(r[col.product], kop)) skipped.push({ row, reason: 'academyBonus' });
      else kept.push({ date, group, author: text(r[col.author]), invoice, row, kop });
    }
  }
  const total = new Map<string, number>();
  for (const p of kept) total.set(p.invoice, (total.get(p.invoice) ?? 0) + (p.kop ?? 0));
  const badAmounts = kept.filter((p) => p.kop === null).map(({ row, date, invoice }) => ({ row, date, invoice }));
  const rows = uniqueInvoices(kept, (p) => normalizeName(p.author))
    .map(({ date, group, author, invoice }) => ({ date, group, author, invoice, amount: total.get(invoice)! }))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.invoice < b.invoice ? -1 : a.invoice > b.invoice ? 1 : 0));
  return { rows, skipped: skipped.sort((a, b) => a.row - b.row), badAmounts };
}

export function parsePaymentsXlsx(buf: ArrayBuffer): ReturnType<typeof parsePaymentsGrid> {
  return parsePaymentsGrid(readGrid(buf));
}
