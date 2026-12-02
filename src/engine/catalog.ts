import type { GroupCode } from './types';

/** Магазины: лавка игрушек, подарки под ёлку, чердак (счета 6+), подвал (счета 20+). */
export type Shop = 'tree' | 'gift' | 'attic' | 'cellar';
export type Currency = 'coins' | 'flakes' | 'keys';
export type Tier = 1 | 2 | 3 | 4 | 5;
/** Места комнаты домика (волна 2б): пять «уюта» за снежинки (attic) и пять «большого» за ключики (cellar). */
export type RoomPlace = 'wall' | 'window' | 'light' | 'rug' | 'smalls' | 'sofa' | 'fireplace' | 'corner' | 'table' | 'shelves';
export const ROOM_PLACES: readonly RoomPlace[] = ['wall', 'window', 'light', 'rug', 'smalls', 'sofa', 'fireplace', 'corner', 'table', 'shelves'];
export const PLACE_SHOP: Record<RoomPlace, 'attic' | 'cellar'> = {
  wall: 'attic', window: 'attic', light: 'attic', rug: 'attic', smalls: 'attic',
  sofa: 'cellar', fireplace: 'cellar', corner: 'cellar', table: 'cellar', shelves: 'cellar',
};
export const PLACE_TITLE: Record<RoomPlace, string> = {
  wall: 'Стена', window: 'Окно', light: 'Свет', rug: 'Ковёр', smalls: 'Мелочи на подоконнике',
  sofa: 'Диван', fireplace: 'Камин', corner: 'Угол комнаты', table: 'Стол', shelves: 'Полки',
};

/**
 * Места вещей снаружи домика до волны 2б — заморожены: по ним старые покупки (без цвета) заменяли друг друга.
 * Вещь, которую группа заменила снаружи, в комнате не возвращается, даже если её новое место — другое.
 */
export const LEGACY_PLACE: Readonly<Record<number, string>> = {
  201: 'door', 202: 'door', 203: 'door', 204: 'window', 205: 'window', 206: 'window', 207: 'eave', 208: 'eave', 209: 'eave',
  210: 'roof', 211: 'roof', 212: 'porch', 213: 'porch',
  301: 'left', 302: 'left', 303: 'left', 304: 'right', 305: 'right', 306: 'right', 307: 'path', 308: 'path',
  309: 'big', 310: 'big', 311: 'big', 312: 'live', 313: 'live',
};

/** Палитры перекраски вещей комнаты: цвет покупки — индекс 0…4, у старых покупок — 0. */
export type PaletteKind = 'warm' | 'lights' | 'wood';
export const PALETTES: Record<PaletteKind, readonly { name: string; hex: string }[]> = {
  warm: [{ name: 'бордовый', hex: '#8a1f3a' }, { name: 'изумрудный', hex: '#2f6b4a' }, { name: 'сапфировый', hex: '#2f4f8a' }, { name: 'горчичный', hex: '#c28a12' }, { name: 'пыльно-розовый', hex: '#c77a8a' }],
  lights: [{ name: 'тёплый белый', hex: '#ffd27a' }, { name: 'янтарный', hex: '#ff9a3c' }, { name: 'ледяной', hex: '#8fd3ff' }, { name: 'розовый', hex: '#ff8fb3' }, { name: 'мятный', hex: '#b6f27a' }],
  wood: [{ name: 'орех', hex: '#7a4a24' }, { name: 'светлый дуб', hex: '#b98a52' }, { name: 'вишня', hex: '#8a3a2a' }, { name: 'белёный', hex: '#e6dccb' }, { name: 'графит', hex: '#4a4a52' }],
};
export const PALETTE_OF: Record<RoomPlace, PaletteKind> = {
  wall: 'warm', window: 'warm', light: 'lights', rug: 'warm', smalls: 'warm',
  sofa: 'warm', fireplace: 'wood', corner: 'warm', table: 'wood', shelves: 'wood',
};
export const COLORS = 5;
/** Игрушки ёлки: общие (1–30), серия группы (4GK), редкая серии (4G6), игрушка дня из коллекции Круэллы (501–508). */
export type ToyKind = 'common' | 'series' | 'rare' | 'day';

export interface CatalogItem {
  /** постоянный код: хранится в журнале покупок, не меняется и не переиспользуется */
  code: number;
  shop: Shop;
  name: string;
  price: number;
  /** имя картинки в манифесте `src/square/art.ts` */
  art: string;
  /** ярус ёлки, только у игрушек */
  tier?: Tier;
  /** место домика, только у чердака и подвала */
  place?: RoomPlace;
  /** вид игрушки ёлки (волна 2а) */
  kind?: ToyKind;
  /** чья серия: такую игрушку покупает только эта группа */
  group?: GroupCode;
}

export const TIERS: readonly Tier[] = [1, 2, 3, 4, 5];
/** Мест на ярусах снизу вверх. */
export const TIER_SIZES: readonly number[] = [20, 16, 13, 10, 7];
export const TREE_SLOTS = TIER_SIZES.reduce((s, n) => s + n, 0);

const toy = (tier: Tier, i: number, name: string, price: number): CatalogItem => {
  const code = (tier - 1) * 6 + i;
  return { code, shop: 'tree', name, price, art: `toy-${String(code).padStart(2, '0')}`, tier, kind: 'common' };
};

/** Цифра группы в коде серии `4GK`: сервер узнаёт хозяина серии по коду, без таблицы. */
export const GROUP_DIGIT: Record<GroupCode, number> = { СР1: 1, СР2: 2, СР3: 3, СР5: 5, СР6: 6, СР9: 9 };
export const seriesCode = (g: GroupCode, k: 1 | 2 | 3 | 4 | 5 | 6): number => 400 + GROUP_DIGIT[g] * 10 + k;
/** Цены серии — средняя цена яруса; редкая (6-я) — на пятом ярусе, верхняя цена ёлки, одна на группу. */
const SERIES_PRICE = [5, 6, 7, 9, 12, 14] as const;
const SERIES_NAMES: Record<GroupCode, readonly [string, string, string, string, string, string]> = {
  СР1: ['Шар с гривой', 'Львиный бубенец', 'Корона', 'Лапка', 'Золотой лев', 'Царская мантия'],
  СР2: ['Монетка', 'Мешочек монет', 'Цилиндр', 'Сундучок', 'Золотой слиток', 'Монетный дождь'],
  СР3: ['Зелёный носок', 'Мешок с подарками', 'Колпак Гринча', 'Хитрая улыбка', 'Украденная звезда', 'Ёлка наоборот'],
  СР5: ['Звёздный шар', 'Свиток мудрости', 'Фонарь-светляк', 'Планета с кольцом', 'Созвездие', 'Звёздная карта'],
  СР6: ['Шар-глобус', 'Книжка', 'Очки', 'Колба', 'Телескоп', 'Глобус знаний'],
  СР9: ['Голубой шар', 'Гриб-домик', 'Цветок', 'Бантик', 'Корзинка', 'Волшебная палочка'],
};
const SERIES_GROUPS = Object.keys(SERIES_NAMES) as GroupCode[];
const seriesItems = (g: GroupCode): CatalogItem[] => SERIES_NAMES[g].map((name, i) => {
  const k = (i + 1) as 1 | 2 | 3 | 4 | 5 | 6;
  const code = seriesCode(g, k);
  return { code, shop: 'tree', name, price: SERIES_PRICE[i]!, art: `toy-${code}`, tier: (k === 6 ? 5 : k) as Tier, kind: k === 6 ? 'rare' : 'series', group: g };
});

/** Коллекция Круэллы — игрушки дня: без яруса (вешаются на любое свободное место), верхняя цена ёлки. */
export const DAY_POOL: readonly number[] = [501, 502, 503, 504, 505, 506, 507, 508];
export const DAY_PRICE = 14;
const DAY_NAMES = ['Хрустальный олень', 'Музыкальная шкатулка', 'Фарфоровая балерина', 'Жар-птица', 'Серебряные сани', 'Звездочёт', 'Ледяной дворец', 'Рубиновое сердце'];
const dayItems = (): CatalogItem[] => DAY_POOL.map((code, i) => ({ code, shop: 'tree', name: DAY_NAMES[i]!, price: DAY_PRICE, art: `toy-${code}`, kind: 'day' }));
/** Вещь комнаты: магазин — по месту; номера и цены старых вещей домика (201–213, 301–313) не менялись, названия — комнатные. */
const thing = (code: number, place: RoomPlace, name: string, price: number): CatalogItem => ({
  code, shop: PLACE_SHOP[place], name, price, art: `thing-${code}`, place,
});

/** Каталог спеки 4.4 и 4.7. Цены после старта не меняются: засчитанные покупки пересчитываются по текущим. */
export const CATALOG: readonly CatalogItem[] = [
  toy(1, 1, 'Красный шар', 4), toy(1, 2, 'Синий шар со снежинкой', 5), toy(1, 3, 'Золотой шар', 6),
  toy(1, 4, 'Еловая ветка с лентой', 4), toy(1, 5, 'Леденец', 5), toy(1, 6, 'Бубенцы', 6),
  toy(2, 1, 'Ледяная сосулька', 5), toy(2, 2, 'Пряничный человечек', 6), toy(2, 3, 'Карамельная трость', 7),
  toy(2, 4, 'Мандарин', 5), toy(2, 5, 'Свечка', 6), toy(2, 6, 'Соломенная звезда', 7),
  toy(3, 1, 'Варежка', 6), toy(3, 2, 'Колокольчик', 7), toy(3, 3, 'Лошадка-качалка', 9),
  toy(3, 4, 'Шишка в снегу', 6), toy(3, 5, 'Барабан', 7), toy(3, 6, 'Паровозик', 9),
  toy(4, 1, 'Звёздный шар', 8), toy(4, 2, 'Снеговик', 9), toy(4, 3, 'Домик-фонарик', 11),
  toy(4, 4, 'Месяц со звёздами', 8), toy(4, 5, 'Ангел', 9), toy(4, 6, 'Карусель', 11),
  toy(5, 1, 'Золотая шишка', 10), toy(5, 2, 'Щелкунчик', 12), toy(5, 3, 'Хрустальная снежинка', 14),
  toy(5, 4, 'Серебряная снежинка', 10), toy(5, 5, 'Часы-куранты', 12), toy(5, 6, 'Золотая карета', 14),

  { code: 101, shop: 'gift', name: 'Маленький подарок', price: 5, art: 'gift-s' },
  { code: 102, shop: 'gift', name: 'Подарок', price: 10, art: 'gift-m' },
  { code: 103, shop: 'gift', name: 'Большой подарок', price: 20, art: 'gift-l' },

  // уют — снежинки
  thing(201, 'wall', 'Еловый венок', 10), thing(202, 'wall', 'Венок с колокольчиками', 12), thing(203, 'wall', 'Большой бант', 14),
  thing(214, 'wall', 'Картина «Зимний лес»', 16), thing(215, 'wall', 'Часы с кукушкой', 18),
  thing(204, 'window', 'Ящики с ветками', 12), thing(205, 'window', 'Свечи в окнах', 13), thing(206, 'window', 'Носки с подарками', 15),
  thing(216, 'window', 'Морозные узоры', 11), thing(217, 'window', 'Шторы с бахромой', 16),
  thing(207, 'light', 'Тёплая гирлянда', 18), thing(208, 'light', 'Разноцветная гирлянда', 20), thing(209, 'light', 'Гирлянда-сосульки', 22),
  thing(212, 'light', 'Фонарики-звёзды', 12), thing(218, 'light', 'Люстра со свечами', 17),
  thing(219, 'rug', 'Вязаный коврик', 12), thing(220, 'rug', 'Ковёр с узором', 18), thing(221, 'rug', 'Коврик «белый мишка»', 16),
  thing(222, 'rug', 'Лоскутный коврик', 14), thing(223, 'rug', 'Ковёр-снежинка', 16),
  thing(210, 'smalls', 'Звезда-ночник', 22), thing(211, 'smalls', 'Фигурка оленя', 26), thing(213, 'smalls', 'Колокольчик', 14),
  thing(224, 'smalls', 'Снежный шар', 14), thing(225, 'smalls', 'Подсвечник', 12),
  // большое — ключики
  thing(314, 'sofa', 'Диван-честерфилд', 24), thing(315, 'sofa', 'Кресло-качалка', 20), thing(316, 'sofa', 'Мягкий диван с пледом', 28),
  thing(317, 'sofa', 'Кресло-мешок', 16), thing(310, 'sofa', 'Диван из подушек-сугробов', 26),
  thing(312, 'fireplace', 'Камин с какао', 20), thing(318, 'fireplace', 'Кирпичная печь', 22), thing(319, 'fireplace', 'Мраморный камин', 30),
  thing(320, 'fireplace', 'Печка-буржуйка', 16), thing(309, 'fireplace', 'Камин с изразцами', 28),
  thing(305, 'corner', 'Ёлочка в кадке', 14), thing(303, 'corner', 'Ёлочка из леденцов', 12), thing(321, 'corner', 'Напольная ваза с ветками', 20),
  thing(322, 'corner', 'Санки с подарками', 24), thing(323, 'corner', 'Пианино', 30),
  thing(304, 'table', 'Стол-сани с подарками', 18), thing(324, 'table', 'Стол с самоваром', 22), thing(325, 'table', 'Чайный столик', 16),
  thing(326, 'table', 'Стол с угощением', 26), thing(311, 'table', 'Праздничный стол', 30),
  thing(306, 'shelves', 'Полка со щелкунчиками', 16), thing(301, 'shelves', 'Полка со снеговиками', 14), thing(302, 'shelves', 'Полка с оленями', 16),
  thing(307, 'shelves', 'Полка с фонариками', 15), thing(308, 'shelves', 'Полка с леденцами', 17), thing(313, 'shelves', 'Кот на полке', 18),

  ...SERIES_GROUPS.flatMap(seriesItems),
  ...dayItems(),
];

/** Серия группы: 6 игрушек по порядку K (1–5 — ярусы, 6 — редкая). */
export const seriesOf = (g: GroupCode): CatalogItem[] => CATALOG.filter((i) => i.group === g);

const BY_CODE = new Map(CATALOG.map((i) => [i.code, i]));
export const itemByCode = (code: number): CatalogItem | undefined => BY_CODE.get(code);

export const CURRENCY_OF: Record<Shop, Currency> = { tree: 'coins', gift: 'coins', attic: 'flakes', cellar: 'keys' };

/** Цвет вещи комнаты по индексу покупки (вне палитры — цвет 0). */
export function colorOf(item: CatalogItem, color: number): { name: string; hex: string } {
  const palette = PALETTES[PALETTE_OF[item.place ?? 'sofa']];
  return palette[color] ?? palette[0]!;
}

/** Ярус места 1..66 (места нумеруются снизу вверх). */
export function tierOfSlot(slot: number): Tier {
  let last = 0;
  for (const t of TIERS) {
    last += TIER_SIZES[t - 1]!;
    if (slot <= last) return t;
  }
  return 5;
}

/** Места яруса по возрастанию. */
export function slotsOfTier(tier: Tier): number[] {
  const first = TIER_SIZES.slice(0, tier - 1).reduce((s, n) => s + n, 0);
  return Array.from({ length: TIER_SIZES[tier - 1]! }, (_, i) => first + 1 + i);
}
