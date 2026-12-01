import type { RoomPlace } from '@/engine/catalog';

/** Рамка вещи в кадре комнаты (доли 16:9): `x` — центр, `y` — низ вещи, `w` — ширина, `z` — глубина (больше — ближе). */
export interface RoomBox { x: number; y: number; w: number; z: number }

/** Раскладка 10 мест — одинаковая во всех комнатах (макет `tools/room-template.py`). */
export const PLACE_BOX: Record<RoomPlace, RoomBox> = {
  rug: { x: 0.48, y: 0.90, w: 0.36, z: 1 },
  fireplace: { x: 0.15, y: 0.66, w: 0.22, z: 2 },
  wall: { x: 0.33, y: 0.42, w: 0.15, z: 3 },
  window: { x: 0.61, y: 0.47, w: 0.22, z: 4 },
  smalls: { x: 0.55, y: 0.47, w: 0.08, z: 5 },
  light: { x: 0.50, y: 0.16, w: 0.80, z: 6 },
  shelves: { x: 0.84, y: 0.40, w: 0.14, z: 7 },
  corner: { x: 0.07, y: 0.94, w: 0.12, z: 8 },
  sofa: { x: 0.36, y: 0.88, w: 0.28, z: 9 },
  table: { x: 0.60, y: 0.90, w: 0.18, z: 10 },
};

/** Копия общей ёлки в правом углу комнаты (решение владельца 01.12): только игрушки группы. */
export const TREE_BOX: RoomBox = { x: 0.85, y: 0.96, w: 0.24, z: 7.5 };
