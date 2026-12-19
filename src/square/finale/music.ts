/**
 * Музыка финала (спека финала, раздел 9): три отрывка «Щелкунчика» Чайковского из свободных записей Wikimedia Commons
 * (скачаны с разрешения владельца 19.12, режет `tools/music/finale.mjs`). 1 — «Танец феи Драже» (шаги 1–4), 2 — «Трепак»
 * (номинации), 3 — кода «Вальса цветов» (звезда, люди, поклон; последний аккорд — в начале праздника). Чистые функции.
 */
import type { Act, ActId } from './plan';

export type MusicNo = Act['music'];

export const FINALE_TRACKS: Record<MusicNo, { file: string; title: string }> = {
  1: { file: 'assets/finale/music/sugarplum.mp3', title: '«Танец феи Драже»' },
  2: { file: 'assets/finale/music/trepak.mp3', title: '«Трепак»' },
  3: { file: 'assets/finale/music/waltz.mp3', title: '«Вальс цветов»' },
};

/** Строка авторов внизу экрана в конце церемонии и на празднике: для CC BY обязательна. */
export const FINALE_CREDITS =
  'Музыка: П. И. Чайковский, «Щелкунчик» — «Танец феи Драже»: Kevin MacLeod (incompetech.com), CC BY 3.0; ' +
  '«Трепак»: Philip Milman, CC BY 3.0 (creativecommons.org/licenses/by/3.0); «Вальс цветов»: оркестр ВВС США, общественное достояние';

/** Смены музыки: на первом шаге с новым номером. */
export function musicCues(acts: readonly Act[]): { music: MusicNo; act: ActId }[] {
  const out: { music: MusicNo; act: ActId }[] = [];
  for (const a of acts) if (out.at(-1)?.music !== a.music) out.push({ music: a.music, act: a.id });
  return out;
}

/** «Звук» на ТВ (спека 9): по умолчанию выключен, выбор помнит этот браузер. */
export const SQUARE_SOUND_KEY = 'squareSound';

export function readSquareSound(s: Pick<Storage, 'getItem'>): boolean {
  try {
    return s.getItem(SQUARE_SOUND_KEY) === '1';
  } catch {
    return false;
  }
}

export function writeSquareSound(s: Pick<Storage, 'setItem'>, on: boolean): void {
  try {
    s.setItem(SQUARE_SOUND_KEY, on ? '1' : '0');
  } catch {
    // хранилище закрыто (приватное окно) — выбор живёт до перезагрузки
  }
}
