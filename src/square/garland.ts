import type { GroupCode } from '@/engine/types';
import { GROUP_STYLE } from './layout';

export const WARM = 0xffd35c;
export const SILVER = 0xd8dde6;

/** Лампочка группы: её цвет, у СР5 (тёмно-синий почти не светится) — серебро. */
const bulbOf = (g: GroupCode) => (g === 'СР5' ? SILVER : parseInt(GROUP_STYLE[g].color.slice(1), 16));

/** Цвета `n` лампочек гирлянды недели: цвет победителя вперемежку с тёплым; ничья — пополам слева направо. */
export function garlandColors(winners: readonly GroupCode[], n: number): number[] {
  return Array.from({ length: n }, (_, i) => {
    if (!winners.length || i % 2 === 1) return WARM;
    const part = Math.min(winners.length - 1, Math.floor((i * winners.length) / n));
    return bulbOf(winners[part]!);
  });
}
