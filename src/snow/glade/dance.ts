import type { GroupCode } from '@/engine/types';
import { SNOW_POSE } from '../art';

export type DanceId = 'jig' | 'maracas' | 'twist' | 'snow' | 'tango' | 'disco';

/** Танец каждой Снегурочки (спека части 4, раздел 7). */
export const DANCE_OF: Record<GroupCode, DanceId> = { СР1: 'jig', СР2: 'maracas', СР3: 'twist', СР5: 'snow', СР6: 'tango', СР9: 'disco' };

/**
 * Кадр танца с момента `at` (мс от начала части): поза листа, отражение относительно обычного взгляда, сдвиг вбок
 * и подскок — в сотых ширины поляны, наклон — в градусах. Сцена ставит позу в `at` и плавно ведёт к сдвигу, подскоку
 * и наклону до следующего кадра.
 */
export interface Move {
  at: number;
  frame: number;
  flip: boolean;
  dx: number;
  hop: number;
  angle: number;
}

/** Начало (радость), середина по кругу в такт, концовка со своей финальной позой; потом сцена ставит «стоит». */
export interface Dance {
  intro: Move[];
  introMs: number;
  loop: Move[];
  loopMs: number;
  outro: Move[];
  outroMs: number;
}

const { stand, joy, step } = SNOW_POSE;
const [d1, d2, d3] = SNOW_POSE.dance;

const mv = (at: number, frame: number, o: Partial<Omit<Move, 'at' | 'frame'>> = {}): Move => ({ at, frame, flip: false, dx: 0, hop: 0, angle: 0, ...o });
const times = (n: number, f: (i: number) => Move): Move[] => Array.from({ length: n }, (_, i) => f(i));

/** Середина: сколько долей в круге и кадры по долям (`b` — доля, мс). */
function loopOf(d: DanceId, b: number): { beats: number; moves: Move[] } {
  const h = b / 2;
  switch (d) {
    case 'jig': // быстрые подскоки, танец 1 ↔ шаг
      return { beats: 4, moves: times(8, (i) => mv(i * h, i % 2 ? step : d1, { hop: i % 2 ? 0 : 0.9 })) };
    case 'maracas': // покачивание ±7°, танец 2 ↔ танец 3 на каждую долю
      return { beats: 4, moves: times(4, (i) => mv(i * b, i % 2 ? d3 : d2, { angle: i % 2 ? -7 : 7 })) };
    case 'twist': // повороты корпуса — отражение через долю, танец 1 ↔ танец 2
      return { beats: 4, moves: times(4, (i) => mv(i * b, i % 2 ? d2 : d1, { flip: i % 2 === 1, angle: i % 2 ? -3 : 3 })) };
    case 'snow': // кружение — отражение через полдоли, хлопки (радость) на 2-ю и 4-ю доли
      return { beats: 4, moves: times(8, (i) => mv(i * h, i % 4 === 2 ? joy : d1, { flip: i % 2 === 1, hop: i % 4 === 2 ? 0.3 : 0 })) };
    case 'tango': { // шаги в сторону и обратно, танец 3 на сильную долю
      const dx = [0, 0.75, 1.5, 1.5, 1.5, 0.75, 0, 0];
      const frame = [d3, step, step, d1, d3, step, step, d1];
      return { beats: 8, moves: times(8, (i) => mv(i * b, frame[i], { dx: dx[i], angle: frame[i] === d3 ? -4 : 0 })) };
    }
    case 'disco': // рука вверх (танец 2), притоп (шаг), разворот на 4-ю долю
      return { beats: 4, moves: [mv(0, d2), mv(b, step, { hop: 0.4 }), mv(2 * b, d2), mv(3 * b, step, { flip: true, hop: 0.4 })] };
  }
}

/** Концовка 0,8 с: финальная поза танца (таблица спеки), последний кадр — она же. */
function outroOf(d: DanceId): Move[] {
  switch (d) {
    case 'jig': return [mv(0, joy, { hop: 1.2 }), mv(400, joy)];
    case 'maracas': return [mv(0, d3, { angle: 5 }), mv(400, d3)];
    case 'twist': return [mv(0, d2, { flip: true }), mv(400, d2)];
    case 'snow': return [mv(0, joy, { flip: true, hop: 0.5 }), mv(400, joy)];
    case 'tango': return [mv(0, d3, { angle: -6 })]; // драматичная пауза: поза держится всю концовку
    case 'disco': return [mv(0, d2, { hop: 0.6 }), mv(400, d2)];
  }
}

/** Расписание танца `d` при доле `beatMs` (см. `danceBeatMs`). */
export function danceSteps(d: DanceId, beatMs: number): Dance {
  const { beats, moves } = loopOf(d, beatMs);
  return {
    intro: [mv(0, joy, { hop: 0.6 }), mv(200, joy)],
    introMs: 400,
    loop: moves,
    loopMs: beats * beatMs,
    outro: outroOf(d),
    outroMs: 800,
  };
}

/** Середина танца после конфет (08.12) — целыми кругами, не короче этого. */
export const DANCE_MIN_MS = 3500;

/** Сколько кругов середины: не короче `DANCE_MIN_MS`. */
export function danceLoops(d: Dance): number {
  return Math.max(1, Math.ceil(DANCE_MIN_MS / d.loopMs));
}

/**
 * Длина начала танца, начатого в `now`, когда песня играет с `songT0`: не короче `introMs`, и середина вступает
 * на долю песни. Песня с началом танца — как раньше: до первой доли после `introMs`.
 */
export function danceIntroMs(now: number, songT0: number, introMs: number, beatMs: number): number {
  const end = songT0 + Math.ceil((now + introMs - songT0) / beatMs - 1e-9) * beatMs;
  return end - now;
}

/** Стоять после танца. */
export const DANCE_REST = stand;

/** Доля танца: доля песни (60000 / bpm), умноженная или делённая на 2, ближе всего к 450 мс; при равенстве — медленнее. */
export function danceBeatMs(bpm: number): number {
  const base = 60000 / bpm;
  let best = base;
  for (let k = -3; k <= 3; k++) {
    const x = base * 2 ** k;
    const dx = Math.abs(x - 450);
    const db = Math.abs(best - 450);
    if (dx < db || (dx === db && x > best)) best = x;
  }
  return best;
}
