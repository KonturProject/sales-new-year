import { CURRENCY_OF, type Currency, type RoomPlace } from './catalog';
import { byId, itemOf, type Purchase } from './purchase';
import type { GroupCode } from './types';

/** Что стоит в комнате группы: на месте последняя неотменённая вещь и её цвет (у старых покупок — 0). */
export type HouseState = Partial<Record<RoomPlace, { purchaseId: number; item: number; color: number }>>;

export function houseState(group: GroupCode, purchases: readonly Purchase[]): HouseState {
  const state: HouseState = {};
  for (const p of [...purchases].sort(byId)) {
    if (p.group !== group || p.cancelledAt !== null) continue;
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
