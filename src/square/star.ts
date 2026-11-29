/** Цвет звезды, пока не горит ни один ярус: бледный голубой силуэт. */
export const GHOST = 0x7c82c0;

/**
 * Облик звезды на макушке по числу заполненных ярусов (0..5): с каждым ярусом ярче и теплее, на пятом — полный цвет
 * и сияние. Заменяет подъёмник: звезда видна с любой точки площади и не требует механизма.
 */
export function starLook(step: number): { tint: number; alpha: number; glow: boolean } {
  const s = Math.min(5, Math.max(0, step));
  const t = s / 5;
  const ch = (shift: number) => Math.round(((GHOST >> shift) & 255) + (255 - ((GHOST >> shift) & 255)) * t);
  return { tint: (ch(16) << 16) | (ch(8) << 8) | ch(0), alpha: Math.round((0.45 + 0.55 * t) * 100) / 100, glow: s === 5 };
}
