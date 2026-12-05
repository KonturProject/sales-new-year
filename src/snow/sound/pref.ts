/** Звук поляны: браузер помнит выбор (спека части 4, раздел 8). По умолчанию — выключен. */
export const SOUND_KEY = 'snowSound';

export function readSound(s: Pick<Storage, 'getItem'>): boolean {
  try {
    return s.getItem(SOUND_KEY) === '1';
  } catch {
    return false;
  }
}

export function writeSound(s: Pick<Storage, 'setItem'>, on: boolean): void {
  try {
    s.setItem(SOUND_KEY, on ? '1' : '0');
  } catch {
    // хранилище закрыто (приватный режим) — выбор живёт до перезагрузки
  }
}
