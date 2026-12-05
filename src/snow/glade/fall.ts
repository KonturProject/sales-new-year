/** Видимых конфет одного начисления не больше — дальше число растёт на `step` за попадание. */
const MAX_VISIBLE = 175;

/**
 * Как падают конфеты одного начисления на `n`: сколько видно, через сколько мс следующая, на сколько растёт число
 * за попадание. Последняя доводит число ровно до цели. Всё падение — не дольше 12 с.
 */
export function fallPlan(n: number): { count: number; intervalMs: number; step: number } {
  const count = Math.max(1, Math.min(n, MAX_VISIBLE));
  const intervalMs = Math.min(350, Math.max(60, Math.round(9000 / count)));
  return { count, intervalMs, step: n / count };
}

/**
 * Осадка: через это время после попадания (короткий отскок) конфета впечатывается в горку. Коротко: чаша над
 * горлом мешка узкая, и при частом падении живые тела иначе копятся и перелетают через стенки.
 */
export const SETTLE_MS = 150;
/** Дольше этого конфета не живёт: застряла или уснула над линией — засчитать и впечатать. */
export const CANDY_MAX_MS = 3000;

/** Число на мешке после `hits` попаданий из `total`: от старта к цели без накопленной ошибки, последнее — ровно цель. */
export function fallShown(from: number, to: number, hits: number, total: number): number {
  return hits >= total ? to : from + Math.round(((to - from) * hits) / total);
}

/** Что сделать с конфетой сейчас: засчитать попадание и (или) впечатать в горку и убрать тело. */
export function candyStep(
  c: { born: number; hitAt: number | null; sleeping: boolean; below: boolean },
  now: number,
): { hit: boolean; stamp: boolean } {
  const old = now - c.born > CANDY_MAX_MS;
  if (c.hitAt === null) {
    const stamp = c.sleeping || old;
    return { hit: stamp || c.below, stamp };
  }
  return { hit: false, stamp: c.sleeping || old || now - c.hitAt > SETTLE_MS };
}

/** Жёсткий конец падения начисления на `n`: последняя конфета, её осадка и запас на её жизнь. */
export function fallDeadlineMs(n: number): number {
  const p = fallPlan(n);
  return p.count * p.intervalMs + SETTLE_MS + CANDY_MAX_MS;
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
