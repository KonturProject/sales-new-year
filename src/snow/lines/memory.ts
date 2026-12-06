export const GREET_KEY = 'snowGreet';

/** День последнего диалога в этой странице: без хранилища диалог всё равно звучит раз в день, а не на каждом опросе. */
let shownDay: string | null = null;

/**
 * Первый показ поляны за день в этом браузере (`today` — дата сервера `YYYY-MM-DD`): да — и день запоминается.
 * Хранилище недоступно (приватное окно) — помнит только эта страница.
 */
export function firstToday(storage: Pick<Storage, 'getItem' | 'setItem'>, today: string): boolean {
  if (shownDay === today) return false;
  let stored: string | null = null;
  try {
    stored = storage.getItem(GREET_KEY);
  } catch { /* приватное окно */ }
  shownDay = today;
  if (stored === today) return false;
  try {
    storage.setItem(GREET_KEY, today);
  } catch { /* приватное окно */ }
  return true;
}
