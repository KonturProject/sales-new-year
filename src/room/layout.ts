import type { RoomPlace } from '@/engine/catalog';

/** Рамка вещи в кадре комнаты (доли 16:9): `x` — центр, `y` — низ вещи, `w` — ширина, `z` — глубина (больше — ближе). */
export interface RoomBox { x: number; y: number; w: number; z: number }

/** Раскладка 10 мест — одинаковая во всех комнатах (макет `tools/room-template.py`). */
export const PLACE_BOX: Record<RoomPlace, RoomBox> = {
  rug: { x: 0.50, y: 0.95, w: 0.44, z: 1 },
  fireplace: { x: 0.15, y: 0.66, w: 0.22, z: 2 },
  wall: { x: 0.33, y: 0.42, w: 0.15, z: 3 },
  window: { x: 0.61, y: 0.47, w: 0.22, z: 4 },
  smalls: { x: 0.53, y: 0.47, w: 0.07, z: 5 },
  light: { x: 0.50, y: 0.13, w: 0.34, z: 6 },
  shelves: { x: 0.84, y: 0.40, w: 0.14, z: 7 },
  corner: { x: 0.07, y: 0.94, w: 0.12, z: 8 },
  sofa: { x: 0.36, y: 0.88, w: 0.28, z: 9 },
  table: { x: 0.60, y: 0.90, w: 0.18, z: 10 },
};

/** Вещи меньше рамки своего места (доля ширины): что стоит на подоконнике или висит в окне, фонарики и люстра. */
export const ITEM_SCALE: Readonly<Record<number, number>> = { 204: 0.62, 205: 0.55, 206: 0.6, 216: 0.85, 212: 0.6, 218: 0.6, 315: 0.62, 317: 0.62 };
/** Висячие вещи света — ниже гирлянд: фонарики и люстра висят на шнурах от потолка (низ вещи, доля кадра). */
export const ITEM_Y: Readonly<Record<number, number>> = { 212: 0.36, 218: 0.33 };

/** Ковёр лежит на полу: картинка нарисована сверху-спереди, на полу комнаты её сплющиваем по высоте. */
export const RUG_SQUASH = 0.45;

/** Копия общей ёлки в правом углу комнаты (решение владельца 01.12): только игрушки группы. */
export const TREE_BOX: RoomBox = { x: 0.85, y: 0.96, w: 0.24, z: 7.5 };

/**
 * Как вещь крепится в комнате (комнаты 2.0, правила владельца 02.12):
 * `against` — стоит на полу у задней стены (камин, пианино); `floor` — отдельно на полу (диван, стол), опора целиком на полу;
 * `rug` — лежит на полу; `wall` — висит на стене; `sill` — стоит на светлой кромке подоконника;
 * `aboveWindow` — гирлянда над окном; `ceiling` — висит с потолка; `onWindow` — на самом окне (шторы, узоры, носки).
 */
export type Mount = 'against' | 'floor' | 'rug' | 'wall' | 'sill' | 'aboveWindow' | 'ceiling' | 'onWindow';

/**
 * `size` — высота в ростах маскота (against, floor, wall, sill, ceiling), доля ширины кадра (rug) или ширина в ширинах окна
 * (aboveWindow, onWindow). `foot` — доля высоты картинки снизу, которую занимает опора (floor): она вся должна быть на полу.
 * `anchor` — у вещей на окне: к верху окна, к середине стекла или к подоконнику.
 */
export interface ItemFit { mount: Mount; size: number; foot?: number; anchor?: 'top' | 'center' | 'bottom' }

export const ITEM_FIT: Readonly<Record<number, ItemFit>> = {
  // стена — над камином
  201: { mount: 'wall', size: 0.62 }, 202: { mount: 'wall', size: 0.62 }, 203: { mount: 'wall', size: 0.55 },
  214: { mount: 'wall', size: 0.66 }, 215: { mount: 'wall', size: 0.72 },
  // окно
  204: { mount: 'sill', size: 0.42 }, 205: { mount: 'sill', size: 0.5 },
  206: { mount: 'onWindow', size: 0.72, anchor: 'top' }, 216: { mount: 'onWindow', size: 0.8, anchor: 'center' },
  217: { mount: 'onWindow', size: 1.22, anchor: 'bottom' },
  // свет: гирлянды над окном, фонарики и люстра — с потолка
  207: { mount: 'aboveWindow', size: 1.0 }, 208: { mount: 'aboveWindow', size: 1.09 }, 209: { mount: 'aboveWindow', size: 1.05 },
  212: { mount: 'ceiling', size: 0.8 }, 218: { mount: 'ceiling', size: 0.78 },
  // ковёр — доля ширины кадра
  219: { mount: 'rug', size: 0.3 }, 220: { mount: 'rug', size: 0.44 }, 221: { mount: 'rug', size: 0.38 }, 222: { mount: 'rug', size: 0.4 },
  223: { mount: 'rug', size: 0.36 },
  // мелочи на подоконнике
  210: { mount: 'sill', size: 0.32 }, 211: { mount: 'sill', size: 0.32 }, 213: { mount: 'sill', size: 0.32 }, 224: { mount: 'sill', size: 0.3 },
  225: { mount: 'sill', size: 0.34 },
  // диван — отдельно на полу
  314: { mount: 'floor', size: 0.92, foot: 0.25 }, 315: { mount: 'floor', size: 1.05, foot: 0.2 }, 316: { mount: 'floor', size: 0.95, foot: 0.25 },
  317: { mount: 'floor', size: 0.8, foot: 0.35 }, 310: { mount: 'floor', size: 0.9, foot: 0.3 },
  // камин — у стены
  312: { mount: 'against', size: 1.2 }, 318: { mount: 'against', size: 1.25 }, 319: { mount: 'against', size: 1.15 },
  320: { mount: 'against', size: 1.35 }, 309: { mount: 'against', size: 1.3 },
  // угол — у стены
  305: { mount: 'against', size: 0.85 }, 303: { mount: 'against', size: 0.9 }, 321: { mount: 'against', size: 0.8 },
  322: { mount: 'against', size: 0.65 }, 323: { mount: 'against', size: 0.95 },
  // стол — отдельно на полу
  304: { mount: 'floor', size: 0.85, foot: 0.25 }, 324: { mount: 'floor', size: 1.02, foot: 0.2 }, 325: { mount: 'floor', size: 0.8, foot: 0.25 },
  326: { mount: 'floor', size: 0.85, foot: 0.25 }, 311: { mount: 'floor', size: 0.9, foot: 0.25 },
  // полки — на стене над углом
  306: { mount: 'wall', size: 0.6 }, 301: { mount: 'wall', size: 0.6 }, 302: { mount: 'wall', size: 0.6 }, 307: { mount: 'wall', size: 0.6 },
  308: { mount: 'wall', size: 0.6 }, 313: { mount: 'wall', size: 0.55 },
};
