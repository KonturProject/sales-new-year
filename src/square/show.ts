/**
 * Часовой показ (волна 2б, решения владельца 30.11 и 01.12): в рабочий день, в первые 10 минут каждого часа —
 * комнаты шести групп, лавка Круэллы и облёт ёлки. Показ не прерывается ничем. С 03.12 им управляет пульт в админке
 * («Экран» → «Часовой показ»): вкл./выкл. по частям, часы, секунды на комнату и лавку, запуск вручную.
 */
const WINDOW_MINUTES = 10;

/** Настройки пульта (сервер, снимок `show`): часы «с … до …» — начало каждого часа промежутка. */
export interface ShowConfig { on: boolean; rooms: boolean; shop: boolean; tour: boolean; from: number; to: number; roomSec: number; shopSec: number }

/** Как было до пульта: включён, все части, с 10 до 18, по 58 секунд. */
export const DEFAULT_SHOW: ShowConfig = { on: true, rooms: true, shop: true, tour: true, from: 10, to: 18, roomSec: 58, shopSec: 58 };

/** Настройки из снимка; у сервера без пульта поля нет — как было. */
export const showConfig = (raw: ShowConfig | undefined): ShowConfig => ({ ...DEFAULT_SHOW, ...(raw ?? {}) });

/** Кнопки пульта: команды экрану. */
export type ShowCommand = 'showAll' | 'showRooms' | 'showTour';

/** Что играет показ: по расписанию — включённые части, по кнопке — её части при любых флажках; секунды — из настроек. */
export interface ShowParts { rooms: boolean; shop: boolean; tour: boolean; roomMs: number; shopMs: number }

export function showParts(cfg: ShowConfig, command?: ShowCommand): ShowParts {
  const ms = { roomMs: cfg.roomSec * 1000, shopMs: cfg.shopSec * 1000 };
  if (command === 'showAll') return { rooms: true, shop: true, tour: true, ...ms };
  if (command === 'showRooms') return { rooms: true, shop: false, tour: false, ...ms };
  if (command === 'showTour') return { rooms: false, shop: false, tour: true, ...ms };
  return { rooms: cfg.rooms, shop: cfg.shop, tour: cfg.tour, ...ms };
}

/** Пора ли показ: включён и есть что показать, рабочий день, час в промежутке, минуты 0…9, в этот час показа ещё не было. */
export function showDue(nowIso: string, lastShowAt: string | null, working: boolean, cfg: ShowConfig = DEFAULT_SHOW): boolean {
  if (!working || !cfg.on || !(cfg.rooms || cfg.shop || cfg.tour)) return false;
  const hour = Number(nowIso.slice(11, 13));
  const minute = Number(nowIso.slice(14, 16));
  if (hour < cfg.from || hour >= cfg.to || minute >= WINDOW_MINUTES) return false;
  // дата и час вместе: вчерашний показ в тот же час сегодняшнему не мешает
  return lastShowAt === null || lastShowAt.slice(0, 13) !== nowIso.slice(0, 13);
}
