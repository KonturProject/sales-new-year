import type { SceneEvent } from './events';

/** Как показать: полностью, коротко (только прыжок, 5 с) или сразу на месте (общий залп искр). */
export interface Planned {
  event: SceneEvent;
  mode: 'full' | 'short' | 'instant';
}

/** Порядок очереди: финал → возврат Гринча → покупки → платёжки → остальное → часовой показ (встаёт последним; начавшись, не прерывается). */
const RANK: Partial<Record<SceneEvent['kind'], number>> = { finale: 0, grinchReturn: 1, purchase: 2, payment: 3, show: 5 };
const rank = (e: SceneEvent) => RANK[e.kind] ?? 4;

/** Сколько покупок показываем полностью и сколько коротко, когда их накопилось больше `CROWD`. */
const FULL = 2;
const SHORT_UNTIL = 10;
const CROWD = 4;

/**
 * Очередь сцен по спеке 6.2: порядок по видам (внутри — как пришли), много покупок — короче. `alreadyFull` — сколько
 * покупок этой очереди уже показано полностью (идущая сцена тоже в счёте «накопилось»).
 */
export function plan(events: readonly SceneEvent[], alreadyFull = 0): Planned[] {
  const ordered = events.map((event, i) => ({ event, i })).sort((x, y) => rank(x.event) - rank(y.event) || x.i - y.i);
  const crowd = events.filter((e) => e.kind === 'purchase').length + alreadyFull > CROWD;
  let n = alreadyFull;
  return ordered.map(({ event }) => {
    if (event.kind !== 'purchase' || !crowd) return { event, mode: 'full' };
    n++;
    return { event, mode: n <= FULL ? 'full' : n <= SHORT_UNTIL ? 'short' : 'instant' };
  });
}
