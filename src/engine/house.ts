import { CURRENCY_OF, LEGACY_PLACE, type Currency, type RoomPlace } from './catalog';
import { byId, itemOf, type Purchase } from './purchase';
import type { GroupCode } from './types';

/** Что стоит в комнате группы: на месте последняя неотменённая вещь и её цвет (у старых покупок — 0). */
export type HouseState = Partial<Record<RoomPlace, { purchaseId: number; item: number; color: number }>>;

/** Покупка снаружи домика до 2б: старый номер и нет цвета (сервер 2б пишет цвет каждой вещи комнаты). */
const legacyPlace = (p: Purchase): string | undefined => (p.color === undefined || p.color === null ? LEGACY_PLACE[p.item] : undefined);

export function houseState(group: GroupCode, purchases: readonly Purchase[]): HouseState {
  const mine = [...purchases].sort(byId).filter((p) => p.group === group && p.cancelledAt === null && itemOf(p));
  // старые вещи сначала заменяют друг друга по старым местам снаружи — заменённая снаружи в комнату не возвращается
  const lastOld = new Map<string, number>();
  for (const p of mine) {
    const old = legacyPlace(p);
    if (old) lastOld.set(old, p.id);
  }
  const state: HouseState = {};
  for (const p of mine) {
    const old = legacyPlace(p);
    if (old && lastOld.get(old) !== p.id) continue;
    const place = itemOf(p)?.place;
    if (place) state[place] = { purchaseId: p.id, item: p.item, color: p.color ?? 0 };
  }
  return state;
}

/** Потрачено группой по валютам (по текущим ценам каталога); отменённое и незнакомое не считается. */
export function spentOf(group: GroupCode, purchases: readonly Purchase[]): Record<Currency, number> {
  const spent: Record<Currency, number> = { coins: 0, flakes: 0, keys: 0 };
  for (const p of purchases) {
    const item = p.group === group && p.cancelledAt === null ? itemOf(p) : undefined;
    if (item) spent[CURRENCY_OF[item.shop]] += item.price;
  }
  return spent;
}
