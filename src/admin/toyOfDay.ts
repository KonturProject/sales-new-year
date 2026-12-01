import { serverToday, type Snapshot } from '@/data/api';
import { buildFacts } from '@/data/facts';
import { addDays, isWorkingDay } from '@/engine/calendar';
import { DAY_POOL, itemByCode } from '@/engine/catalog';
import { toyOfDayState } from '@/engine/toyOfDay';
import type { DateStr } from '@/engine/types';

/** Строка блока «Игрушка дня» в админке: сегодня или завтра. */
export interface ToyOfDayRow {
  date: DateStr;
  /** «Сегодня, 10.12» */
  title: string;
  item: number;
  name: string;
  /** «в продаже до 18:00», «купила СР3», «ушла в 18:00», «выйдет утром», «выходной» */
  status: string;
  /** заменить можно, пока игрушку не купили и витрина в этот день работает (сервер проверит то же) */
  canReplace: boolean;
}

const dm = (d: DateStr) => `${d.slice(8)}.${d.slice(5, 7)}`;

/** Игрушка дня сегодня и завтра — что в витрине, что с ней и можно ли заменить. */
export function toyOfDayRows(s: Snapshot): ToyOfDayRow[] {
  const today = serverToday(s);
  const cfg = buildFacts(s, today).rank.cfg;
  const overrides = s.toyOfDay ?? {};
  return ([[today, 'Сегодня', s.serverNow.slice(11, 16)], [addDays(today, 1), 'Завтра', '00:00']] as const).map(([date, word, time]) => {
    const st = toyOfDayState({ purchases: s.purchases, date, time, working: isWorkingDay(date, cfg), overrides });
    const status = st.status === 'bought' ? `купила ${st.group}`
      : st.status === 'rest' ? 'выходной'
        : st.status === 'gone' ? 'ушла в 18:00'
          : date === today ? 'в продаже до 18:00' : 'выйдет утром';
    return { date, title: `${word}, ${dm(date)}`, item: st.item, name: itemByCode(st.item)?.name ?? `№${st.item}`, status, canReplace: st.status === 'open' };
  });
}

/** Тело `setToyOfDay` или понятная ошибка. */
export function replaceToyBody(row: ToyOfDayRow, item: number): { body: { date: DateStr; item: number } } | { error: string } {
  if (!row.canReplace) return { error: 'Эту игрушку дня уже не заменить' };
  if (!DAY_POOL.includes(item)) return { error: 'Выберите игрушку из коллекции Круэллы' };
  if (item === row.item) return { error: 'Эта игрушка уже стоит на этот день' };
  return { body: { date: row.date, item } };
}
