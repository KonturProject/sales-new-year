import type { GroupCode } from '@/engine/types';

/**
 * Отрывок песни группы (спека части 4, раздел 8; записи выбрал владелец 06.12). Отрывок режет `tools/music/cut.mjs`:
 * петля `loopStart…loopEnd` (секунды от начала файла) начинается на доле и длится целое число тактов; песня в крупном
 * плане вступает с `loopStart`. Темп — для танца в такт.
 */
export interface Track {
  /** Путь от корня сайта. */
  file: string;
  bpm: number;
  loopStart: number;
  loopEnd: number;
  credit: string;
  license: 'CC BY 3.0' | 'общественное достояние' | 'своя запись';
}

const MACLEOD = (title: string) => `«${title}» — Kevin MacLeod (incompetech.com), CC BY 3.0`;

export const TRACKS: Record<GroupCode, Track> = {
  СР1: { file: 'assets/snow/music/sr1.mp3', bpm: 120.25, loopStart: 0.25, loopEnd: 30.188, credit: MACLEOD('Jingle Bells'), license: 'CC BY 3.0' },
  СР2: { file: 'assets/snow/music/sr2.mp3', bpm: 159, loopStart: 0.25, loopEnd: 31.948, credit: MACLEOD('We Wish You a Merry Christmas'), license: 'CC BY 3.0' },
  СР3: { file: 'assets/snow/music/sr3.mp3', bpm: 90, loopStart: 0.02, loopEnd: 32.02, credit: MACLEOD('Deck the Halls'), license: 'CC BY 3.0' },
  СР5: {
    file: 'assets/snow/music/sr5.mp3', bpm: 132, loopStart: 0.25, loopEnd: 27.523,
    credit: '«Щедрик» (М. Леонтович) — оркестр ВВС США Band of the Rockies, общественное достояние', license: 'общественное достояние',
  },
  СР6: {
    file: 'assets/snow/music/sr6.mp3', bpm: 112.75, loopStart: 0.25, loopEnd: 32.179,
    credit: '«O Tannenbaum» — оркестр ВВС США Heartland of America, «Raptor», общественное достояние', license: 'общественное достояние',
  },
  // своя запись — tools/music/yolochka.mjs: мелодия Бекмана по нотам из общественного достояния, синтез
  СР9: { file: 'assets/snow/music/sr9.mp3', bpm: 116, loopStart: 0.25, loopEnd: 37.491, credit: '«В лесу родилась ёлочка» (мелодия Л. Бекмана) — своя запись', license: 'своя запись' },
};

/** Строка авторов внизу раскрытой поляны и страницы руководства: для CC BY обязательна. */
export const MUSIC_CREDITS =
  'Музыка: Kevin MacLeod (incompetech.com), CC BY 3.0 (creativecommons.org/licenses/by/3.0) — «Jingle Bells», «We Wish You a Merry Christmas», «Deck the Halls»; ' +
  'оркестры ВВС США (Band of the Rockies, Heartland of America) — «Щедрик» М. Леонтовича и «O Tannenbaum», общественное достояние; ' +
  '«В лесу родилась ёлочка» — мелодия Л. Бекмана, своя запись.';
