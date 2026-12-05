/** Видимых конфет одного начисления не больше — дальше число растёт на `step` за попадание. */
const MAX_VISIBLE = 175;

/**
 * Как падают конфеты одного начисления на `n`: сколько видно, через сколько мс следующая, на сколько растёт число
 * за попадание. Последняя доводит число ровно до цели. Всё падение с осадкой (1,5 с) — не дольше 12 с.
 */
export function fallPlan(n: number): { count: number; intervalMs: number; step: number } {
  const count = Math.max(1, Math.min(n, MAX_VISIBLE));
  const intervalMs = Math.min(350, Math.max(60, Math.round(9000 / count)));
  return { count, intervalMs, step: n / count };
}
