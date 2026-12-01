import { expect, test } from 'vitest';
import { CATALOG, colorOf, CURRENCY_OF, DAY_POOL, DAY_PRICE, itemByCode, PALETTE_OF, PALETTES, PLACE_SHOP, PLACE_TITLE, ROOM_PLACES, seriesCode, seriesOf, slotsOfTier, tierOfSlot, TIERS, TREE_SLOTS } from './catalog';
import { balances, wallet } from './coins';

test('каталог: 33 товара ёлки и подарков + 51 вещь комнаты + 36 серий групп + 8 игрушек дня, коды не повторяются, по 6 общих игрушек на ярус', () => {
  expect(CATALOG).toHaveLength(30 + 3 + 25 + 26 + 36 + 8);
  expect(new Set(CATALOG.map((i) => i.code)).size).toBe(CATALOG.length);
  const common = CATALOG.filter((i) => i.kind === 'common');
  for (const t of TIERS) expect(common.filter((i) => i.tier === t)).toHaveLength(6);
  expect(common.filter((i) => i.tier === 5).map((i) => i.price)).toEqual([10, 12, 14, 10, 12, 14]);
});

test('серии: коды 4GK, ярусы 1–5 и редкая на пятом, цены 5/6/7/9/12/14', () => {
  expect(seriesOf('СР5').map((i) => [i.code, i.tier, i.price, i.kind])).toEqual([
    [451, 1, 5, 'series'], [452, 2, 6, 'series'], [453, 3, 7, 'series'], [454, 4, 9, 'series'], [455, 5, 12, 'series'], [456, 5, 14, 'rare'],
  ]);
  expect(seriesCode('СР9', 6)).toBe(496);
  expect(itemByCode(411)?.group).toBe('СР1');
  expect(seriesOf('СР3').every((i) => i.shop === 'tree' && i.group === 'СР3' && i.art === `toy-${i.code}`)).toBe(true);
});

test('коллекция Круэллы: 501–508, магазин ёлки, без яруса, цена 14', () => {
  expect(DAY_POOL).toEqual([501, 502, 503, 504, 505, 506, 507, 508]);
  expect(DAY_PRICE).toBe(14);
  expect(DAY_POOL.map((c) => itemByCode(c)).every((i) => i?.shop === 'tree' && i.tier === undefined && i.price === 14 && i.kind === 'day' && i.art === `toy-${i.code}`)).toBe(true);
});

test('старые коды и цены не изменились (цены после старта не меняются)', () => {
  const old = [[1,4],[2,5],[3,6],[4,4],[5,5],[6,6],[7,5],[8,6],[9,7],[10,5],[11,6],[12,7],[13,6],[14,7],[15,9],[16,6],[17,7],[18,9],[19,8],[20,9],[21,11],[22,8],[23,9],[24,11],[25,10],[26,12],[27,14],[28,10],[29,12],[30,14],[101,5],[102,10],[103,20],[201,10],[202,12],[203,14],[204,12],[205,13],[206,15],[207,18],[208,20],[209,22],[210,22],[211,26],[212,12],[213,14],[301,14],[302,16],[303,12],[304,18],[305,14],[306,16],[307,15],[308,17],[309,28],[310,26],[311,30],[312,20],[313,18]];
  expect(old.map(([c]) => [c, itemByCode(c!)?.price])).toEqual(old);
});

test('коды яруса идут подряд', () => {
  expect(CATALOG.filter((i) => i.tier === 2 && i.kind === 'common').map((i) => i.code)).toEqual([7, 8, 9, 10, 11, 12]);
});

test('room places have at least five items each: 10 мест комнаты, вещи места — из магазина места', () => {
  expect(ROOM_PLACES).toEqual(['wall', 'window', 'light', 'rug', 'smalls', 'sofa', 'fireplace', 'corner', 'table', 'shelves']);
  expect(ROOM_PLACES.map((p) => PLACE_SHOP[p])).toEqual([...Array(5).fill('attic'), ...Array(5).fill('cellar')]);
  for (const place of ROOM_PLACES) {
    const items = CATALOG.filter((i) => i.place === place);
    expect(items.length, place).toBeGreaterThanOrEqual(5);
    expect(items.every((i) => i.shop === PLACE_SHOP[place] && i.art === `thing-${i.code}`), place).toBe(true);
  }
  expect(PLACE_TITLE.corner).toBe('Угол комнаты');
  expect(CATALOG.filter((i) => i.shop === 'attic' || i.shop === 'cellar').every((i) => i.place !== undefined)).toBe(true);
});

test('old exterior codes keep price and shop: старые вещи домика переехали в комнату с теми же ценами', () => {
  const moved = [[201, 'wall'], [204, 'window'], [207, 'light'], [210, 'smalls'], [212, 'light'], [213, 'smalls'],
    [301, 'shelves'], [303, 'corner'], [304, 'table'], [305, 'corner'], [309, 'fireplace'], [310, 'sofa'], [311, 'table'], [312, 'fireplace'], [313, 'shelves']] as const;
  expect(moved.map(([c]) => [c, itemByCode(c)?.place])).toEqual(moved);
  expect([201, 213, 301, 313].map((c) => itemByCode(c)?.shop)).toEqual(['attic', 'attic', 'cellar', 'cellar']);
  expect([214, 225, 314, 326].map((c) => itemByCode(c)?.shop)).toEqual(['attic', 'attic', 'cellar', 'cellar']);
  expect(itemByCode(226)).toBeUndefined();
  expect(itemByCode(327)).toBeUndefined();
});

test('palettes have five colors: тёплая, огоньки, дерево', () => {
  for (const k of ['warm', 'lights', 'wood'] as const) expect(PALETTES[k]).toHaveLength(5);
  expect(PALETTE_OF.light).toBe('lights');
  expect(PALETTE_OF.table).toBe('wood');
  expect(colorOf(itemByCode(314)!, 1)).toEqual({ name: 'изумрудный', hex: '#2f6b4a' });
  expect(colorOf(itemByCode(207)!, 2)).toEqual({ name: 'ледяной', hex: '#8fd3ff' });
  expect(colorOf(itemByCode(324)!, 0)).toEqual({ name: 'орех', hex: '#7a4a24' });
});

test('полная комната: уют 57–100 снежинок, большое 74–136 ключиков', () => {
  const sum = (shop: string, pick: (p: number[]) => number) => {
    const byPlace = new Map<string, number[]>();
    for (const i of CATALOG) if (i.shop === shop) byPlace.set(i.place!, [...(byPlace.get(i.place!) ?? []), i.price]);
    return [...byPlace.values()].reduce((s, p) => s + pick(p), 0);
  };
  const min = (p: number[]) => Math.min(...p);
  const max = (p: number[]) => Math.max(...p);
  expect([sum('attic', min), sum('attic', max), sum('cellar', min), sum('cellar', max)]).toEqual([57, 100, 74, 136]);
});

test('места ярусов', () => {
  expect(TREE_SLOTS).toBe(66);
  expect([1, 20, 21, 36, 37, 49, 50, 59, 60, 66].map(tierOfSlot)).toEqual([1, 1, 2, 2, 3, 3, 4, 4, 5, 5]);
  expect(slotsOfTier(5)).toEqual([60, 61, 62, 63, 64, 65, 66]);
});

test('валюта магазина', () => {
  expect(CURRENCY_OF).toEqual({ tree: 'coins', gift: 'coins', attic: 'flakes', cellar: 'keys' });
  expect(itemByCode(309)).toMatchObject({ shop: 'cellar', price: 28, place: 'fireplace' });
  expect(itemByCode(999)).toBeUndefined();
});

test('честность: равный процент — равные монеты', () => {
  const small = wallet({ paid: 8, gameCents: 1600, quality: 0, qualityNorm: 1, long: 0, longNorm: 1 });
  const big = wallet({ paid: 25, gameCents: 5000, quality: 0, qualityNorm: 1, long: 0, longNorm: 1 });
  expect([small.coins, big.coins]).toEqual([50, 50]);
});

test('ноль плана и нормы', () => {
  expect(wallet({ paid: 3, gameCents: 0, quality: 4, qualityNorm: 0, long: 2, longNorm: 0 })).toEqual({ percent: 0, coins: 0, flakes: 0, keys: 0 });
});

test('дробный процент хранится, монеты вниз', () => {
  const w = wallet({ paid: 13, gameCents: 2730, quality: 320, qualityNorm: 513, long: 138, longNorm: 194 });
  expect(w.percent).toBeCloseTo(47.619, 3);
  expect([w.coins, w.flakes, w.keys]).toEqual([47, 62, 71]);
});

test('точный процент не теряет монету на дробях', () => {
  expect(wallet({ paid: 29, gameCents: 10000, quality: 29, qualityNorm: 100, long: 7, longNorm: 0.7 })).toMatchObject({ coins: 29, flakes: 29, keys: 1000 });
});

test('баланс может уйти в минус', () => {
  expect(balances({ percent: 10, coins: 10, flakes: 0, keys: 0 }, { coins: 14, flakes: 0, keys: 0 }, { coins: 0, flakes: 5, keys: 0 })).toEqual({ coins: -4, flakes: 5, keys: 0 });
});
