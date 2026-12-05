import type { Snapshot } from '@/data/api';
import { formatRub, parseRub, rubInput, RUB_HINT } from '@/engine/format';
import { weekKop, type ClosedWeek, type SnowSettings, type WeekKey } from '@/engine/snow';
import { GROUPS, type DateStr, type GroupCode } from '@/engine/types';

export const WEEK_KEYS: readonly WeekKey[] = ['1', '2', '3'];
/** Пределы `setSnow` на сервере (`MAX_KOP`, `SNOW_THRESHOLD_MAX` в Code.gs). */
const MAX_PLAN_KOP = 100_000_000_000;
const MAX_THRESHOLD = 300;

/** Текст клеток вкладки: план недели в рублях без разделителей, порог в процентах; пусто — не задано. */
export interface SnowCells {
  plans: Record<WeekKey, Record<GroupCode, string>>;
  threshold: Record<WeekKey, string>;
}

const byWeek = <T>(f: (w: WeekKey) => T) => Object.fromEntries(WEEK_KEYS.map((w) => [w, f(w)])) as Record<WeekKey, T>;
const byGroup = <T>(f: (g: GroupCode) => T) => Object.fromEntries(GROUPS.map((g) => [g, f(g)])) as Record<GroupCode, T>;

export function snowCells(snow?: SnowSettings): SnowCells {
  return {
    plans: byWeek((w) => byGroup((g) => {
      const kop = snow?.plans[w]?.[g];
      return kop === undefined ? '' : rubInput(kop);
    })),
    threshold: byWeek((w) => {
      const t = snow?.threshold[w];
      return t === null || t === undefined ? '' : String(t);
    }),
  };
}

/** Тело `setSnow` из клеток: план целой строкой (решение владельца 04.12), порог — целое 0…300; первая ошибка останавливает всё. */
export function snowBody(cells: SnowCells):
  | { plans: Record<WeekKey, Partial<Record<GroupCode, number | null>>>; threshold: Record<WeekKey, number | null> }
  | { error: string } {
  const plans = byWeek(() => ({}) as Partial<Record<GroupCode, number | null>>);
  const threshold = byWeek(() => null as number | null);
  for (const w of WEEK_KEYS) {
    for (const g of GROUPS) {
      const text = cells.plans[w][g];
      if (text.trim() === '') {
        plans[w][g] = null;
        continue;
      }
      const kop = parseRub(text);
      if (kop === null) return { error: `Неделя ${w}, ${g}: ${RUB_HINT}` };
      if (kop > MAX_PLAN_KOP) return { error: `Неделя ${w}, ${g}: план не больше ${formatRub(MAX_PLAN_KOP)}` };
      plans[w][g] = kop;
    }
  }
  for (const w of WEEK_KEYS) {
    const text = cells.threshold[w].trim();
    if (text === '') continue;
    if (!/^\d+$/.test(text) || Number(text) > MAX_THRESHOLD) return { error: `Порог недели ${w}: целое число от 0 до ${MAX_THRESHOLD}` };
    threshold[w] = Number(text);
  }
  return { plans, threshold };
}

/** Рубли групп по неделям Снегурочек (копейки) из снимка. */
export function snowFacts(s: Snapshot): Record<WeekKey, Record<GroupCode, number>> {
  const money = s.money ?? [];
  return byWeek((w) => byGroup((g) => weekKop(money, g, Number(w) as 1 | 2 | 3)));
}

const ddmm = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}`;

/**
 * Строка состояния недели во вкладке. У подведённой — по какой день был файл оплат: итог, подведённый кнопкой
 * до файла за воскресенье, сам не пересчитается (поздние правки итог не меняют), — и подсказка, когда файл уже пришёл.
 */
export function weekState(
  wk: { from: DateStr; to: DateStr },
  c: ClosedWeek | null,
  today: DateStr,
  importedThrough: DateStr | null,
  winners: string,
): string {
  if (!c) return today < wk.from ? 'ещё не началась' : today <= wk.to ? 'идёт' : 'ждёт файла за воскресенье';
  const at = `подведена ${ddmm(c.at)} ${c.at.slice(11, 16)}`;
  if (c.through !== null && c.through >= wk.to) return `${at} по файлу до ${ddmm(c.through)}, ${winners}`;
  const head = `${at} без файла за воскресенье (${c.through ? `файл до ${ddmm(c.through)}` : 'файлов ещё не было'}), ${winners}`;
  return importedThrough !== null && importedThrough >= wk.to
    ? `${head}. Файл за воскресенье уже загружен — нажмите «Переподвести неделю», чтобы итог был по файлу`
    : head;
}
