import type { GroupCode } from '@/engine/types';

/**
 * Раскладка поляны по утверждённому мокапу v4: шестеро в плотном кругу, каждый там, где его домик на площади.
 * x, y — проценты коробки поляны (точка ног); размеры — cqw, сотые ширины коробки.
 */
export interface GladeSpot {
  x: number;
  y: number;
  /** Правая половина круга: смотрит влево, мешок справа. */
  right: boolean;
}

export const GLADE_SPOTS: Record<GroupCode, GladeSpot> = {
  'СР1': { x: 38, y: 57, right: false },
  'СР2': { x: 25, y: 69, right: false },
  'СР6': { x: 39, y: 89, right: false },
  'СР3': { x: 62, y: 57, right: true },
  'СР5': { x: 77, y: 69, right: true },
  'СР9': { x: 64, y: 89, right: true },
};

/** Утоптанный круг в середине — сцена финала. */
export const GLADE_STAGE = { x: 50, y: 72, w: 24, h: 10.5 } as const;

/** Ближе к зрителю (ниже) — крупнее. */
export const spotScale = (y: number): number => 0.8 + 0.27 * (y - 57) / 30;

export const figureHeight = (y: number, mini: boolean): number => (mini ? 16 : 12.5) * spotScale(y);

/** Ширина коробки фигуры (пропорции зимнего листа 89:160). */
export const figureWidth = (y: number, mini: boolean): number => figureHeight(y, mini) * 89 / 160;

/** Мешок растёт с конфетами до 130, пустой — осевший. */
export function sackSize(candies: number | null, y: number, mini: boolean): { w: number; h: number } {
  const k = candies ?? 0;
  const w = (k > 0 ? 4.6 + Math.min(k, 130) / 130 * 4.4 : 5) * spotScale(y) * (mini ? 1.25 : 1);
  return { w, h: k > 0 ? w * 1.05 : w * 0.45 };
}

/** Мешок за спиной снаружи круга: на сколько его ближний край выходит за край фигуры (у левой половины — слева). */
export const sackOffset = (sackW: number): number => -sackW * 0.74;

/** Низ мешка над точкой ног. */
export const sackBottom = (y: number): number => 1.1 * spotScale(y);
