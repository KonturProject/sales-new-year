/**
 * Праздник на площади после финала (спека 14.6, 14.7): какие сценки, кто с кем, что говорят; кольцо догонялок и
 * границы. Чистые функции, случайность — снаружи (`rnd`).
 */
import { P, type Pt } from '../layout';
import { isPerson, type ActorId } from './picture';

/** Благодарности (предложение Claude 19.12, владелец правит): короткие, без имён и чисел, не по роду. */
export const THANKS: readonly string[] = [
  'Спасибо за этот год!', 'Без тебя бы не справились!', 'Какой был декабрь!', 'Звезда — наша общая!',
  'Спасибо, что всегда рядом!', 'Горжусь нашей командой!', 'В новом году — ещё выше!', 'С Новым годом, команда!',
  'Это было мощно!', 'Ты — огонь!', 'Спасибо за поддержку!', 'Мы сделали это!',
  'Ёлка — просто чудо!', 'Тёплых праздников!', 'Отдохнём — и снова в бой!', 'До встречи в январе!',
];
export const REPLIES: readonly string[] = ['И тебе спасибо!', 'Взаимно!', 'Ура!', 'С праздником!'];
/** Люди (не маскоты) говорят и это; в церемонии — каждый по слову. */
export const PEOPLE_LINES: readonly string[] = ['Горжусь вами!', 'Спасибо, команда!', 'Вы — лучшие!', 'Так держать!', 'Вот это команда!', 'Вы — молодцы!'];

export type PartyScene =
  | { kind: 'talk'; a: ActorId; b: ActorId; lines: string[] }
  | { kind: 'snowballs'; a: ActorId; b: ActorId; rounds: number }
  | { kind: 'chase'; a: ActorId; b: ActorId }
  | { kind: 'rest'; a: ActorId };

/** Веса сценок: разговор чаще всего, отдых реже. */
const WEIGHTS: [PartyScene['kind'], number][] = [['talk', 4], ['snowballs', 3], ['chase', 2], ['rest', 1]];

const pick = <T>(rnd: () => number, list: readonly T[]): T => list[Math.min(list.length - 1, Math.floor(rnd() * list.length))]!;

/** Следующая сценка из свободных актёров; никого — `null`; один — отдых. */
export function nextScene(rnd: () => number, free: readonly ActorId[]): PartyScene | null {
  if (!free.length) return null;
  const a = pick(rnd, free);
  let roll = rnd() * WEIGHTS.reduce((s, [, w]) => s + w, 0);
  let kind: PartyScene['kind'] = 'rest';
  for (const [k, w] of WEIGHTS) { if (roll < w) { kind = k; break; } roll -= w; }
  const others = free.filter((id) => id !== a);
  if (kind === 'rest' || !others.length) return { kind: 'rest', a };
  const b = pick(rnd, others);
  if (kind === 'snowballs') return { kind, a, b, rounds: 2 + Math.floor(rnd() * 2) };
  if (kind === 'chase') return { kind, a, b };
  const pool = isPerson(a) ? [...THANKS, ...PEOPLE_LINES] : THANKS;
  const first = pick(rnd, pool);
  const lines = [first, pick(rnd, REPLIES)];
  if (rnd() < 0.5) lines.push(pick(rnd, pool.filter((l) => l !== first)));
  return { kind, a, b, lines };
}

/** Сколько сценок одновременно: на ТВ 3, в лёгком режиме 2. */
export const partyLimit = (low: boolean): number => (low ? 2 : 3);

/** Открытая часть площади для праздника (кадр макета): между домиками, над прудом. */
const AREA = { x0: 400, x1: 1270, y0: 540, y1: 860 } as const;
export function inPartyArea(p: Pt): boolean {
  const a = P(AREA.x0, AREA.y0);
  const b = P(AREA.x1, AREA.y1);
  return p.x >= a.x && p.x <= b.x && p.y >= a.y && p.y <= b.y;
}

/** Кольцо догонялок вокруг заборчика ёлки (кадр макета: центр 836,640, полуоси 220×95), 16 точек по часовой. */
export function chaseLoop(): Pt[] {
  return Array.from({ length: 16 }, (_, i) => {
    const a = (i / 16) * Math.PI * 2;
    return P(836 + Math.cos(a) * 220, 640 + Math.sin(a) * 95);
  });
}

/** Точка рядом с `a` на расстоянии `d` (мир) — со стороны `from`, внутри площади праздника. */
export function beside(a: Pt, from: Pt, d: number): Pt {
  const side = from.x >= a.x ? 1 : -1;
  const lo = P(AREA.x0 + 20, AREA.y0 + 20);
  const hi = P(AREA.x1 - 20, AREA.y1 - 20);
  const x = a.x + side * d;
  const fx = x < lo.x || x > hi.x ? a.x - side * d : x;
  return { x: Math.min(hi.x, Math.max(lo.x, fx)), y: Math.min(hi.y, Math.max(lo.y, a.y + 12)) };
}
