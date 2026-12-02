import type { Facts } from '@/data/facts';
import { itemByCode, type RoomPlace } from '@/engine/catalog';
import { houseState, type HouseState } from '@/engine/house';
import type { Purchase } from '@/engine/purchase';
import type { Hung } from '@/engine/tree';
import type { GroupCode } from '@/engine/types';
import { ROOM_ART, thingArt } from '@/square/art';
import { ITEM_FIT, mascotBox, ROOM_SCENE, thingBox, treeBox, type Box } from './layout';

/** Вещь в кадре: `shadow` — тень касания (на полу и на подоконнике), `flat` — ковёр (сплющен на полу). */
export interface RoomThing { place: RoomPlace; art: string; box: Box; shadow: boolean; flat: boolean }

/** Что нарисовать в комнате группы: фон, вещи по глубине, игрушки группы на копии общей ёлки (номер места — как на большой). */
export interface RoomView {
  group: GroupCode;
  bg: string;
  things: RoomThing[];
  toys: { art: string; slot: number }[];
  /** сколько из 10 мест обставлено (примерка не в счёт) */
  filled: number;
  highlight: RoomPlace | null;
  tree: Box;
  mascot: Box;
  /** тёплые пятна света (камин, ёлка): центр и радиус в долях кадра */
  glows: { x: number; y: number; r: number }[];
}

export interface TryOn { place: RoomPlace; item: number; color: number }

const SHADOW = new Set(['against', 'floor', 'sill']);

export function roomView(group: GroupCode, house: HouseState, hung: readonly Hung[], tryOn?: TryOn | null): RoomView {
  const scene = ROOM_SCENE[group];
  const placed = new Map(Object.entries(house).map(([place, v]) => [place as RoomPlace, { item: v!.item, color: v!.color }]));
  const filled = placed.size;
  if (tryOn) placed.set(tryOn.place, { item: tryOn.item, color: tryOn.color });
  const windowItem = placed.get('window')?.item;
  const things = [...placed].map(([place, v]): RoomThing => {
    const mount = ITEM_FIT[v.item]!.mount;
    return { place, art: thingArt(v.item, v.color), box: thingBox(scene, place, v.item, windowItem), shadow: SHADOW.has(mount), flat: mount === 'rug' };
  }).sort((a, b) => a.box.z - b.box.z);
  const toys = hung.filter((h) => h.group === group).flatMap((h) => {
    const art = itemByCode(h.item)?.art;
    return art ? [{ art, slot: h.slot }] : [];
  });
  const tree = treeBox(scene);
  const glows = [{ x: tree.x, y: tree.y - tree.h * 0.5, r: tree.w * 0.9 }];
  const fire = things.find((t) => t.place === 'fireplace')?.box;
  if (fire) glows.push({ x: fire.x, y: fire.y - fire.h * 0.3, r: fire.w * 1.4 });
  return { group, bg: ROOM_ART[group], things, toys, filled, highlight: tryOn?.place ?? null, tree, mascot: mascotBox(scene), glows };
}

/**
 * Комната на ТВ: покупки, чья сцена ещё ждёт в очереди режиссёра (`hide`), пока не видны — ни вещь, ни перекраска,
 * ни игрушка на ёлке комнаты. Так покупка во время часового показа не «выпрыгивает» дважды.
 */
export function roomViewShown(purchases: readonly Purchase[], f: Facts, g: GroupCode, hide: ReadonlySet<number>): RoomView {
  if (!hide.size) return roomViewFor(f, g);
  return roomView(g, houseState(g, purchases.filter((p) => !hide.has(p.id))), f.tree.hung.filter((h) => !hide.has(h.purchaseId)));
}

/** Комната группы по фактам: её вещи и её игрушки с большой ёлки. */
export function roomViewFor(f: Facts, g: GroupCode, tryOn?: TryOn | null): RoomView {
  return roomView(g, f.groups[g].house, f.tree.hung, tryOn);
}
