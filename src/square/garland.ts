import type { GroupCode } from '@/engine/types';
import { GROUP_STYLE } from './layout';

export const SILVER = 0xd8dde6;
/** Праздничные цвета между лампочками победителя: золото, лёд, ель, сирень, клюква. */
export const FESTIVE = [0xffd35c, 0x6ecbff, 0x8fe07a, 0xd79bff, 0xff6a5a] as const;

/** Лампочка группы: её цвет, у СР5 (тёмно-синий почти не светится) — серебро. */
const bulbOf = (g: GroupCode) => (g === 'СР5' ? SILVER : parseInt(GROUP_STYLE[g].color.slice(1), 16));

/**
 * Цвета `n` лампочек гирлянды недели: цвет победителя через лампочку, между ними праздничные по кругу (гирлянда
 * пёстрая, но видно, чья она); ничья — пополам слева направо; без победителя — праздничные подряд.
 */
export function garlandColors(winners: readonly GroupCode[], n: number): number[] {
  let festive = 0;
  const next = () => FESTIVE[festive++ % FESTIVE.length]!;
  return Array.from({ length: n }, (_, i) => {
    if (!winners.length || i % 2 === 1) return next();
    const part = Math.min(winners.length - 1, Math.floor((i * winners.length) / n));
    return bulbOf(winners[part]!);
  });
}
