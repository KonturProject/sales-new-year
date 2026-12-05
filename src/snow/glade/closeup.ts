import type { CandyEvent } from '@/engine/snow';
import type { GroupCode } from '@/engine/types';

/** Крупный план одной группы: число на мешке от `from` до `to`. */
export interface Shot {
  group: GroupCode;
  from: number;
  to: number;
}

/** Идущий крупный план и ждущие по порядку показа. На группу — не больше одной записи. */
export interface Closeups {
  current: Shot | null;
  waiting: Shot[];
}

export const NO_CLOSEUPS: Closeups = { current: null, waiting: [] };

/**
 * Новое начисление (спека части 4, раздел 5). Группа уже в крупном плане — падение продлевается; уже ждёт — у записи
 * новая цель, `from` прежний (на мешке ещё он). Своя группа кабинета (`own`) встаёт первой сразу за текущим; если
 * текущий чужой — `hurry`: его оставшиеся конфеты досыпаются быстро. На странице руководства (`own` = null) — по
 * порядку прихода.
 */
export function enqueue(q: Closeups, e: CandyEvent, own: GroupCode | null): { q: Closeups; hurry: boolean } {
  if (q.current?.group === e.group) return { q: { ...q, current: { ...q.current, to: e.to } }, hurry: false };
  const old = q.waiting.find((s) => s.group === e.group);
  const entry: Shot = old ? { ...old, to: e.to } : { group: e.group, from: e.from, to: e.to };
  const rest = q.waiting.filter((s) => s.group !== e.group);
  if (e.group !== own) {
    return { q: { ...q, waiting: old ? q.waiting.map((s) => (s.group === e.group ? entry : s)) : [...rest, entry] }, hurry: false };
  }
  return { q: { ...q, waiting: [entry, ...rest] }, hurry: q.current !== null };
}

/** Следующий крупный план: первый ждущий становится текущим; ждущих нет — крупного плана нет. */
export function nextShot(q: Closeups): Closeups {
  const [first, ...rest] = q.waiting;
  return first ? { current: first, waiting: rest } : NO_CLOSEUPS;
}

/**
 * Опрос без событий: ждущие сверяются с числами вида. Нет плана или конфет не больше `from` (платёжку убрали,
 * координатор поправил) — запись уходит, число встаёт сразу. Иначе цель — нынешнее число (сменился план).
 */
export function syncWaiting(q: Closeups, candies: Record<GroupCode, number | null>): { q: Closeups; dropped: GroupCode[] } {
  const dropped: GroupCode[] = [];
  const waiting: Shot[] = [];
  let same = true;
  for (const s of q.waiting) {
    const c = candies[s.group];
    if (c === null || c <= s.from) {
      dropped.push(s.group);
      same = false;
    } else {
      if (c !== s.to) same = false;
      waiting.push(c === s.to ? s : { ...s, to: c });
    }
  }
  return { q: same ? q : { ...q, waiting }, dropped };
}
