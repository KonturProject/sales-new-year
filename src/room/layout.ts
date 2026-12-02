import type { RoomPlace } from '@/engine/catalog';
import type { GroupCode } from '@/engine/types';
import { THING_SIZE } from './thingSize';

/** Рамка в кадре комнаты (доли кадра 16:9): `x` — центр, `y` — низ, `w`/`h` — ширина и высота, `z` — порядок (больше — ближе). */
export interface Box { x: number; y: number; w: number; h: number; z: number }

/** Кадр 16:9: высота в долях кадра → ширина в долях кадра. */
const FRAME = 16 / 9;
/** Рост маскота у задней стены — доля высоты кадра; ближе к зрителю всё крупнее (перспектива). */
export const U = 0.3;
export const scaleAt = (d: number): number => 0.85 + 0.3 * d;
/** Ковёр лежит на полу: картинка нарисована сверху-спереди, на полу её сплющиваем по высоте. */
export const RUG_SQUASH = 0.45;
/** Ёлка (картинка 998×1461): рост в ростах маскота; заборчик — нижние 16,5 % картинки, он весь на полу. */
export const TREE_ART = { w: 998, h: 1461, size: 2.05, foot: 0.165 };
/** Кадр маскота 288×384. Маскот крупнее мерила на четверть — герой комнаты (просьба владельца 02.12: «совсем крохи»). */
const MASCOT_AR = 288 / 384;
export const MASCOT_SIZE = 1.25;

/**
 * Комната (комнаты 2.0, 02.12): замеры фона по пикселям и точки мест. `floor` — линия пола (стык со стеной);
 * окно — рамка и светлая кромка подоконника (`sill`, на ней стоят вещи); `ceiling` — низ потолка (балки Гринча).
 * Точки: x — центр; у вещей на полу `d` — глубина 0 (у стены) … 1 (у зрителя); у настенных `y` — низ.
 */
export interface RoomScene {
  floor: number;
  ceiling: number;
  window: { x0: number; x1: number; top: number; sill: number };
  spots: {
    fireplace: number;
    corner: number;
    /** глубина вещи угла: у стены (по умолчанию) или чуть впереди декора фона, стоящего на полу */
    cornerD?: number;
    wall: { x: number; y: number };
    shelves: { x: number; y: number };
    sofa: { x: number; d: number };
    table: { x: number; d: number };
    rug: { x: number; y: number };
    ceiling: number;
    tree: { x: number; d: number };
    mascot: { x: number; d: number };
  };
}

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
  206: { mount: 'onWindow', size: 0.5, anchor: 'top' }, 216: { mount: 'onWindow', size: 0.8, anchor: 'center' },
  217: { mount: 'onWindow', size: 1.22, anchor: 'bottom' },
  // свет: гирлянды над окном, фонарики и люстра — с потолка
  207: { mount: 'aboveWindow', size: 1.0 }, 208: { mount: 'aboveWindow', size: 1.09 }, 209: { mount: 'aboveWindow', size: 1.05 },
  212: { mount: 'ceiling', size: 0.62 }, 218: { mount: 'ceiling', size: 0.62 },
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
  312: { mount: 'against', size: 1.2 }, 318: { mount: 'against', size: 1.15 }, 319: { mount: 'against', size: 1.05 },
  320: { mount: 'against', size: 1.35 }, 309: { mount: 'against', size: 1.2 },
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

/** Вещи окна, которые стоят на подоконнике: мелочь тогда — в правой части подоконника, иначе — посередине. */
export const SILL_ITEMS: ReadonlySet<number> = new Set([204, 205]);
/** Доля подоконника слева, которую занимает вещь окна на подоконнике (её центр — посередине этой доли). */
const SILL_SPLIT = 0.62;

export const depthY = (s: RoomScene, d: number): number => s.floor + d * (1 - s.floor);
/** Вещь у стены стоит чуть впереди линии пола — опора не на стыке. */
const AGAINST_D = 0.02;

const aspect = (code: number): number => {
  const [w, h] = THING_SIZE[code]!;
  return w / h;
};
/** Рамка по высоте (доля кадра). */
const byHeight = (code: number, x: number, y: number, h: number, z: number): Box => ({ x, y, w: (h * aspect(code)) / FRAME, h, z });
/** Рамка по ширине (доля кадра). */
const byWidth = (code: number, x: number, y: number, w: number, z: number): Box => ({ x, y, w, h: (w / aspect(code)) * FRAME, z });

/** Порядок: ковёр → стена и окно → подоконник → свет → у стены и на полу по низу (ближе к зрителю — выше). */
const Z = { rug: 1, wall: 10, onWindow: 12, sill: 14, aboveWindow: 16, ceiling: 18 } as const;
export const zByFloor = (y: number): number => Math.round(100 + y * 1000);

/**
 * Рамка вещи `item` на месте `place` в комнате. `windowItem` — что стоит на месте «Окно»: мелочь подоконника встаёт
 * в свободную часть подоконника.
 */
export function thingBox(s: RoomScene, place: RoomPlace, item: number, windowItem?: number): Box {
  const fit = ITEM_FIT[item]!;
  const win = s.window;
  const winW = win.x1 - win.x0;
  const mh = (d: number) => fit.size * U * scaleAt(d);
  switch (fit.mount) {
    case 'against': {
      const d = place === 'corner' ? (s.spots.cornerD ?? AGAINST_D) : AGAINST_D;
      const yy = depthY(s, d);
      return byHeight(item, place === 'corner' ? s.spots.corner : s.spots.fireplace, yy, mh(d), zByFloor(yy));
    }
    case 'floor': {
      const spot = place === 'table' ? s.spots.table : s.spots.sofa;
      const y = depthY(s, spot.d);
      return byHeight(item, spot.x, y, mh(spot.d), zByFloor(y));
    }
    case 'rug': {
      const b = byWidth(item, s.spots.rug.x, s.spots.rug.y, fit.size, Z.rug);
      return { ...b, h: b.h * RUG_SQUASH };
    }
    case 'wall': {
      const spot = place === 'shelves' ? s.spots.shelves : s.spots.wall;
      return byHeight(item, spot.x, spot.y, mh(0), Z.wall);
    }
    case 'sill': {
      const split = win.x0 + winW * SILL_SPLIT;
      const x = place === 'window' ? (win.x0 + split) / 2
        : windowItem !== undefined && SILL_ITEMS.has(windowItem) ? (split + win.x1) / 2 : (win.x0 + win.x1) / 2;
      return byHeight(item, x, win.sill, mh(0), Z.sill);
    }
    case 'aboveWindow': {
      const b = byWidth(item, (win.x0 + win.x1) / 2, 0, fit.size * winW, Z.aboveWindow);
      return { ...b, y: Math.max(win.top + 0.02, s.ceiling + b.h + 0.005) };
    }
    case 'ceiling': {
      const h = mh(0.3);
      return byHeight(item, s.spots.ceiling, s.ceiling + h, h, Z.ceiling);
    }
    case 'onWindow': {
      const b = byWidth(item, (win.x0 + win.x1) / 2, 0, fit.size * winW, Z.onWindow);
      const y = fit.anchor === 'top' ? win.top + 0.02 + b.h : fit.anchor === 'center' ? (win.top + win.sill) / 2 + b.h / 2 : win.sill + 0.02;
      // шторы на широком окне не упираются в потолок: уменьшаем, сохраняя низ
      const k = Math.min(1, (y - s.ceiling - 0.005) / b.h);
      return { ...b, y, w: b.w * k, h: b.h * k };
    }
  }
}

export function treeBox(s: RoomScene): Box {
  const { x, d } = s.spots.tree;
  const y = depthY(s, d);
  const h = TREE_ART.size * U * scaleAt(d);
  return { x, y, w: (h * (TREE_ART.w / TREE_ART.h)) / FRAME, h, z: zByFloor(y) };
}

export function mascotBox(s: RoomScene): Box {
  const { x, d } = s.spots.mascot;
  const y = depthY(s, d);
  const h = MASCOT_SIZE * U * scaleAt(d);
  return { x, y, w: (h * MASCOT_AR) / FRAME, h, z: zByFloor(y) };
}

/**
 * Две расстановки (02.12). Узкий декор фона в левом углу (Лев, Гринч, Смурфетта) остаётся виден: камин рядом с ним, вещь угла —
 * между камином и окном (как в пробе Льва). Широкий декор (Скрудж, Йода, Знайка): вещь угла встаёт в левый угол чуть впереди
 * декора (пока угол пуст, виден он), камин — рядом. Диван и стол ближе к зрителю (низкие, не закрывают вещи у стены),
 * маскот между ними на переднем плане, ёлка в правом углу.
 */
const NEAR: RoomScene['spots'] = {
  fireplace: 0.25, corner: 0.43, wall: { x: 0.25, y: 0.26 }, shelves: { x: 0.43, y: 0.36 }, ceiling: 0.43,
  sofa: { x: 0.37, d: 0.65 }, table: { x: 0.72, d: 0.62 }, rug: { x: 0.55, y: 0.985 },
  tree: { x: 0.875, d: 0.36 }, mascot: { x: 0.55, d: 0.93 },
};
const CORNER: RoomScene['spots'] = {
  corner: 0.13, fireplace: 0.31, shelves: { x: 0.13, y: 0.36 }, wall: { x: 0.31, y: 0.26 }, ceiling: 0.19,
  sofa: { x: 0.37, d: 0.65 }, table: { x: 0.72, d: 0.62 }, rug: { x: 0.55, y: 0.985 },
  tree: { x: 0.875, d: 0.36 }, mascot: { x: 0.55, d: 0.93 },
};

/** Замеры фонов по пикселям (02.12): линия пола, окно, светлая кромка подоконника, низ потолка. */
export const ROOM_SCENE: Record<GroupCode, RoomScene> = {
  СР1: { floor: 0.62, ceiling: 0, window: { x0: 0.49, x1: 0.72, top: 0.12, sill: 331 / 720 }, spots: { ...NEAR, fireplace: 0.215, corner: 0.395, wall: { x: 0.215, y: 0.26 }, shelves: { x: 0.395, y: 0.36 }, ceiling: 0.395, sofa: { x: 0.3, d: 0.65 } } },
  // сундук Скруджа в левом углу (до 0,16) остаётся виден: камин сразу за ним
  СР2: { floor: 0.62, ceiling: 0, window: { x0: 0.49, x1: 0.70, top: 0.115, sill: 0.45 }, spots: { ...NEAR, fireplace: 0.265, wall: { x: 0.265, y: 0.26 }, corner: 0.425, shelves: { x: 0.425, y: 0.36 }, ceiling: 0.425 } },
  // у Гринча балки потолка: свет висит ниже — полки чуть ниже
  СР3: { floor: 0.632, ceiling: 0.045, window: { x0: 0.495, x1: 0.72, top: 0.115, sill: 0.47 }, spots: { ...NEAR, shelves: { x: 0.43, y: 0.38 } } },
  // телескоп Йоды стоит на полу до 0,67
  СР5: { floor: 0.614, ceiling: 0, window: { x0: 0.48, x1: 0.70, top: 0.13, sill: 0.454 }, spots: { ...CORNER, corner: 0.15, cornerD: 0.15, shelves: { x: 0.15, y: 0.38 }, fireplace: 0.33, wall: { x: 0.33, y: 0.26 } } },
  // книги и глобус Знайки — до 0,69
  СР6: { floor: 0.646, ceiling: 0, window: { x0: 0.455, x1: 0.705, top: 0.103, sill: 0.445 }, spots: { ...CORNER, cornerD: 0.13 } },
  СР9: { floor: 0.623, ceiling: 0, window: { x0: 0.50, x1: 0.72, top: 0.121, sill: 0.445 }, spots: NEAR },
};
