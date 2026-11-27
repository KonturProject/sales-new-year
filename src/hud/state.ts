import type { Snapshot } from '@/data/api';
import { timelineOf } from '@/data/config';
import type { LinkStatus } from '@/data/store';
import { isWorkingDay } from '@/engine/calendar';
import type { DateStr } from '@/engine/types';

/** Состояние экрана (спека 6.4): что показывать поверх площади. */
export type ScreenKind = 'loading' | 'unset' | 'key' | 'before' | 'game' | 'rest' | 'finale' | 'after';

/** Лавка открывается в 10:00 первого дня (сцена открытия). */
const OPENING = '10:00';

export function screenState(o: { snapshot: Snapshot | null; link: LinkStatus | null; nowIso: string | null; unset?: boolean }): { kind: ScreenKind; offline: boolean } {
  // сборка без адреса сервера (переменная BACKEND_URL не задана): понятная надпись вместо вечного «просыпается»
  if (o.unset) return { kind: 'unset', offline: false };
  const offline = o.link === 'offline';
  if (o.link === 'key') return { kind: 'key', offline: false };
  if (!o.snapshot || !o.nowIso) return { kind: 'loading', offline };
  const today = o.nowIso.slice(0, 10);
  const cfg = timelineOf(o.snapshot).at(today);
  if (o.nowIso < `${cfg.startDate}T${OPENING}:00+03:00`) return { kind: 'before', offline };
  if (o.snapshot.finale) return { kind: 'finale', offline };
  if (today > cfg.endDate) return { kind: 'after', offline };
  if (!isWorkingDay(today, cfg)) return { kind: 'rest', offline };
  return { kind: 'game', offline };
}

export function daysWord(n: number): string {
  const d = n % 10;
  const dd = n % 100;
  if (d === 1 && dd !== 11) return 'день';
  if (d >= 2 && d <= 4 && (dd < 12 || dd > 14)) return 'дня';
  return 'дней';
}

const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];

/** Вывеска: «1 декабря · до Нового года 31 день» (число — отдельно, его выделяем). */
export function signLines(today: DateStr): { title: string; sub: [string, string, string] } {
  const [y, m, d] = today.split('-').map(Number) as [number, number, number];
  const date = `${d} ${MONTHS[m - 1]}`;
  const left = Math.round((Date.UTC(y + 1, 0, 1) - Date.UTC(y, m - 1, d)) / 86_400_000);
  const title = 'Новогодняя площадь';
  if (left <= 1) return { title, sub: [`${date} · завтра Новый год!`, '', ''] };
  return { title, sub: [`${date} · до Нового года `, String(left), ` ${daysWord(left)}`] };
}
