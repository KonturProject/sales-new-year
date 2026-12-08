/** Число на мешке после `hits` попаданий из `total`: от старта к цели без накопленной ошибки, последнее — ровно цель. */
export function fallShown(from: number, to: number, hits: number, total: number): number {
  return hits >= total ? to : from + Math.round(((to - from) * hits) / total);
}

/** Снимок без события во время падения: цель не ниже — догоняем её, ниже или плана нет — падение заканчиваем молча. */
export function fallUpdate(fallTo: number, candies: number | null): 'retarget' | 'finish' {
  return candies === null || candies < fallTo ? 'finish' : 'retarget';
}

/** Ускоренное падение (своя платёжка ждёт за чужим крупным планом): интервал и сколько конфет ещё успеет упасть. */
export const HURRY_MS = 60;
export const HURRY_MAX = 25;

/**
 * Досыпать идущее падение быстро — не дольше 1,5 с: в очереди остаётся не больше `HURRY_MAX` конфет, срезанные
 * вычитаются из `total`, поэтому последняя конфета по `fallShown` доводит число ровно до цели.
 */
export function hurryFall(f: { queue: number; total: number }): { queue: number; total: number; intervalMs: number } {
  const queue = Math.min(f.queue, HURRY_MAX);
  return { queue, total: f.total - (f.queue - queue), intervalMs: HURRY_MS };
}
