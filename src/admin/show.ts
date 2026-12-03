import type { ShowConfig } from '@/square/show';

/** Поля формы «Часовой показ»: флажки и числа, как их ввели. */
export interface ShowForm { on: boolean; rooms: boolean; shop: boolean; tour: boolean; from: string; to: string; roomSec: string; shopSec: string }

const int = (s: string): number | null => (/^\s*\d+\s*$/.test(s) ? Number(s) : null);
const inRange = (n: number | null, min: number, max: number): n is number => n !== null && n >= min && n <= max;

/** Пульт часового показа: тело для `setShow` или понятная ошибка (сервер проверяет то же самое). */
export function showBody(f: ShowForm): { body: { show: ShowConfig } } | { error: string } {
  const from = int(f.from);
  const to = int(f.to);
  if (!inRange(from, 0, 24) || !inRange(to, 0, 24)) return { error: 'Часы — целые числа от 0 до 24' };
  if (from >= to) return { error: 'Час «до» должен быть позже часа «с»' };
  const roomSec = int(f.roomSec);
  if (!inRange(roomSec, 10, 120)) return { error: 'Секунд на комнату — от 10 до 120' };
  const shopSec = int(f.shopSec);
  if (!inRange(shopSec, 10, 120)) return { error: 'Секунд на лавку — от 10 до 120' };
  return { body: { show: { on: f.on, rooms: f.rooms, shop: f.shop, tour: f.tour, from, to, roomSec, shopSec } } };
}
