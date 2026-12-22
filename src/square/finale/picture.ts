/**
 * Финальная картина (спека финала, раздел 5, шаг 7; 15.1): семеро в ряд перед ёлкой, маскоты полукругом за ними — левые
 * группы слева, правые справа, как домики на площади. Координаты — мир площади.
 */
import type { GroupCode } from '@/engine/types';
import { K, P, TREE, type Pt } from '../layout';

/**
 * Люди финала по ролям (без имён): организатор игры, Круэлла (руководитель филиала), директор по продажам, продукт;
 * с 22.12 (спека 15.1) — менеджер по обучению, тренинг-менеджер, подборщик.
 */
export type PersonId = 'organizer' | 'lead' | 'sales' | 'product' | 'training' | 'trainer' | 'recruiter';
/** Порядок в ряду слева направо: первые четверо — в середине (решение Claude, владелец может переставить). */
export const PEOPLE: readonly PersonId[] = ['training', 'organizer', 'lead', 'sales', 'product', 'trainer', 'recruiter'];
/** Актёр финала: маскот группы или человек. */
export type ActorId = GroupCode | PersonId;
export const isPerson = (id: ActorId): id is PersonId => (PEOPLE as readonly string[]).includes(id);

/** Ряд людей — кадр макета: по центру ёлки, перед заборчиком. */
const ROW = { y: 760, x0: 620, step: 72 } as const;
/** Полукруг маскотов (кадр макета): верхний домик — дальше от зрителя, нижний — ближе к людям. */
const ARC: Record<GroupCode, readonly [number, number]> = {
  СР1: [446, 590], СР2: [510, 634], СР6: [576, 692],
  СР3: [1226, 590], СР5: [1162, 634], СР9: [1096, 692],
};

export function finalSpots(): { mascots: Record<GroupCode, Pt>; people: Record<PersonId, Pt> } {
  const mascots = Object.fromEntries(Object.entries(ARC).map(([g, xy]) => [g, P(xy[0], xy[1])])) as Record<GroupCode, Pt>;
  const people = Object.fromEntries(PEOPLE.map((id, i) => [id, P(ROW.x0 + i * ROW.step, ROW.y)])) as Record<PersonId, Pt>;
  return { mascots, people };
}

/**
 * Поклон, как в театре (спека 14.5, 15.1): люди в ряд перед ёлкой, маскоты по краям полумесяцем (кадр макета). Прямой ряд
 * из тринадцати не помещается: слева дом СР6 и фонарь, справа скамейка (`freeGround`). Крайние четверо кланяются со своих мест
 * картины, СР6 и СР9 встают рядом с людьми.
 */
const CURTAIN_Y = 736;
const CURTAIN: readonly (readonly [ActorId, number, number])[] = [
  ['СР1', ...ARC.СР1], ['СР2', ...ARC.СР2], ['СР6', 588, CURTAIN_Y],
  ...PEOPLE.map((id, i) => [id, 650 + i * 62, CURTAIN_Y] as const),
  ['СР9', 1084, CURTAIN_Y], ['СР5', ...ARC.СР5], ['СР3', ...ARC.СР3],
];

export function curtainLine(): Record<GroupCode | PersonId, Pt> {
  return Object.fromEntries(CURTAIN.map(([id, x, y]) => [id, P(x, y)])) as Record<GroupCode | PersonId, Pt>;
}

/** «Лучший», номинация: маскот выходит на шаг вперёд, на овал. */
export function ovalFront(g: GroupCode): Pt {
  const p = finalSpots().mascots[g];
  return { x: p.x, y: p.y + 50 };
}

/** Поклон по одному: шаг вперёд, к зрителю; с краёв полумесяца — ещё и к середине. */
export function bowFront(id: ActorId): Pt {
  const p = curtainLine()[id];
  if (p.y === CURTAIN_Y * K) return { x: p.x, y: p.y + 48 };
  return { x: p.x + (p.x < TREE.cx * K ? 24 : -24), y: p.y + 44 };
}
