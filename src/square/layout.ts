import type { HousePlace } from '@/engine/catalog';
import type { GroupCode } from '@/engine/types';

/**
 * Разметка площади. Координаты — в пикселях ключевого кадра макета (1672×941); площадь — тот же кадр ×2 (3344×1882),
 * мир сцены равен размеру картинки площади, `P` переводит кадр в мир.
 */
export const KEY_W = 1672;
export const KEY_H = 941;
export const W = 3344;
export const K = W / KEY_W;
export const H = Math.round(KEY_H * K);
export type Pt = { x: number; y: number };
export const P = (x: number, y: number): Pt => ({ x: x * K, y: y * K });
type XY = readonly [number, number];
export const pts = (list: readonly XY[]): Pt[] => list.map(([x, y]) => P(x, y));

export interface GroupStyle {
  name: string;
  /** цвет группы на сцене (табличка, бант, гирлянда) */
  color: string;
  home: XY;
  door: XY;
}

export const GROUP_STYLE: Record<GroupCode, GroupStyle> = {
  СР1: { name: 'Лев', color: '#c8473b', home: [345, 312], door: [318, 262] },
  СР2: { name: 'Скрудж', color: '#4f9a52', home: [268, 530], door: [238, 470] },
  СР3: { name: 'Гринч', color: '#e0a82e', home: [1142, 292], door: [1164, 250] },
  СР5: { name: 'Йода', color: '#454b66', home: [1432, 462], door: [1452, 415] },
  СР6: { name: 'Знайка', color: '#8a5cb0', home: [330, 892], door: [302, 840] },
  СР9: { name: 'Смурфетта', color: '#3f7fc4', home: [1472, 762], door: [1492, 705] },
};

/** От домика до прилавка: по дорожкам, мимо фонарей и скамеек. */
export const TO_SHOP: Record<GroupCode, readonly XY[]> = {
  СР1: [[430, 345], [530, 330], [592, 300]],
  СР2: [[372, 520], [470, 430], [548, 345], [592, 300]],
  СР3: [[1085, 345], [960, 322], [700, 318], [592, 300]],
  СР5: [[1310, 470], [1150, 400], [1000, 330], [700, 318], [592, 300]],
  СР6: [[440, 890], [690, 835], [640, 720], [540, 560], [535, 400], [592, 300]],
  СР9: [[1335, 715], [1170, 745], [980, 775], [690, 765], [550, 610], [535, 400], [592, 300]],
};
/** От прилавка к ёлке (перед заборчиком); последняя точка — по месту игрушки. */
export const TO_TREE: readonly XY[] = [[560, 400], [545, 520], [585, 650]];
/** От ёлки домой. */
export const TO_HOME: Record<GroupCode, readonly XY[]> = {
  СР1: [[590, 640], [545, 500], [470, 390]],
  СР2: [[560, 640], [450, 560]],
  СР3: [[1080, 660], [1130, 520], [1110, 380]],
  СР5: [[1080, 690], [1250, 560]],
  СР6: [[700, 800], [470, 885]],
  СР9: [[1080, 760], [1290, 735]],
};

export const SHOP = { counter: [612, 232] as XY, lead: [668, 236] as XY };
/** Ёлка: центр основания, высота силуэта, где стоят маскоты у заборчика, линия глубины. */
export const TREE = { cx: 843, baseY: 706, height: 625, standY: 742, footY: 668, minX: 700, maxX: 990 };
/** Подъёмник звезды справа от ёлки. */
export const LIFT = { x: 1078, y: 712, height: 300 };
export const LAMPS: readonly XY[] = [[433, 333], [1261, 330], [531, 708]];
export const WINDOWS: readonly XY[] = [
  [158, 186], [313, 156], [320, 238], [72, 448], [152, 448], [240, 440], [313, 416],
  [88, 792], [180, 748], [303, 780], [407, 755], [440, 200], [490, 200], [600, 195], [578, 88],
  [1150, 138], [1258, 200], [1108, 205], [1376, 366], [1452, 385], [1546, 370], [1455, 315],
  [1395, 636], [1493, 665], [1597, 648], [1488, 540],
];
/** Куда снегирь роняет монетку: труба домика; у СР2 трубы нет — шпиль купола. */
export const CHIMNEYS: Record<GroupCode, XY> = {
  СР1: [253, 72], СР2: [128, 240], СР3: [1342, 48], СР5: [1578, 190], СР6: [122, 560], СР9: [1564, 476],
};
/** Трубы, из которых идёт дым. */
export const SMOKE: readonly XY[] = [[253, 72], [122, 560], [1342, 48], [1578, 190], [1564, 476]];

/**
 * Места вещей домика (чердак: дверь, окно, карниз, крыша, крыльцо; подвал: слева, справа, дорожка, большое, живое).
 * Предварительно — из точек макета; задача 16 выверяет их по снимкам каждого домика.
 */
type Anchor = { x: number; y: number; scale: number };
const YARD: Record<GroupCode, { attic: XY; wall: readonly XY[]; yard: readonly XY[] }> = {
  СР1: { attic: [313, 150], wall: [[319, 236], [375, 240], [262, 246]], yard: [[255, 312], [432, 300]] },
  СР2: { attic: [262, 372], wall: [[239, 428], [316, 460], [196, 470]], yard: [[352, 512], [160, 540]] },
  СР3: { attic: [1150, 132], wall: [[1164, 218], [1216, 232], [1082, 232]], yard: [[1056, 300], [1232, 292]] },
  СР5: { attic: [1455, 310], wall: [[1452, 380], [1505, 400], [1402, 402]], yard: [[1352, 462], [1530, 470]] },
  СР6: { attic: [300, 690], wall: [[302, 762], [352, 800], [242, 800]], yard: [[205, 918], [428, 884]] },
  СР9: { attic: [1488, 540], wall: [[1492, 650], [1545, 690], [1440, 690]], yard: [[1385, 752], [1590, 776]] },
};
const anchor = ([x, y]: XY, scale: number, dx = 0, dy = 0): Anchor => ({ ...P(x + dx, y + dy), scale });
export const HOUSE_ANCHORS: Record<GroupCode, Record<HousePlace, Anchor>> = Object.fromEntries(
  (Object.keys(YARD) as GroupCode[]).map((g) => {
    const y = YARD[g];
    const door = GROUP_STYLE[g].door;
    return [g, {
      door: anchor(door, 0.42, 0, -14),
      window: anchor(y.wall[1]!, 0.36),
      eave: anchor(y.attic, 0.5, 0, 34),
      roof: anchor(y.attic, 0.4, 0, -26),
      porch: anchor(y.wall[2]!, 0.36),
      left: anchor(y.yard[0]!, 0.5),
      right: anchor(y.yard[1]!, 0.5),
      path: anchor([(door[0] + GROUP_STYLE[g].home[0]) / 2 + 30, GROUP_STYLE[g].home[1] + 18], 0.42),
      big: anchor(y.yard[1]!, 0.62, 40, 30),
      live: anchor(y.yard[0]!, 0.5, -40, 30),
    } satisfies Record<HousePlace, Anchor>];
  }),
) as Record<GroupCode, Record<HousePlace, Anchor>>;

/** Глубины слоёв: всё, что стоит на земле, рисуется по y; эти — поверх. */
export const DEPTH = { bg: 0, prints: 5, pool: 6, tint: 90000, plates: 90002, halo: 90010, snow: 90020, fx: 90030, top: 90040 } as const;

/** Размер игрушки на ёлке и маскота в мире. */
export const TOY_SIZE = 81;
export const MASCOT_SCALE = 0.75;
