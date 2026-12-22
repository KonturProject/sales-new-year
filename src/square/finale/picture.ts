/**
 * Финальная картина (спека финала, раздел 5, шаг 7; 15.1): семеро в ряд перед ёлкой, маскоты полукругом за ними — левые
 * группы слева, правые справа, как домики на площади. Координаты — мир площади.
 */
import type { GroupCode } from '@/engine/types';
import { P, type Pt } from '../layout';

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
  СР1: [434, 586], СР2: [500, 640], СР6: [574, 692],
  СР3: [1238, 586], СР5: [1172, 640], СР9: [1098, 692],
};

export function finalSpots(): { mascots: Record<GroupCode, Pt>; people: Record<PersonId, Pt> } {
  const mascots = Object.fromEntries(Object.entries(ARC).map(([g, xy]) => [g, P(xy[0], xy[1])])) as Record<GroupCode, Pt>;
  const people = Object.fromEntries(PEOPLE.map((id, i) => [id, P(ROW.x0 + i * ROW.step, ROW.y)])) as Record<PersonId, Pt>;
  return { mascots, people };
}

/**
 * Поклон, как в театре (спека 14.5, 15.1): все тринадцать в линию перед ёлкой — левые группы, люди по центру, правые
 * группы (кадр макета). Слева между СР2 и СР6 — фонарь: у него не стоит никто, иначе его свет ложится на персонажа.
 */
const CURTAIN_Y = 760;
const CURTAIN: readonly (readonly [GroupCode | PersonId, number])[] = [
  ['СР1', 418], ['СР2', 480], ['СР6', 585],
  ...PEOPLE.map((id, i) => [id, 650 + i * 62] as const),
  ['СР9', 1087], ['СР5', 1152], ['СР3', 1217],
];

export function curtainLine(): Record<GroupCode | PersonId, Pt> {
  return Object.fromEntries(CURTAIN.map(([id, x]) => [id, P(x, CURTAIN_Y)])) as Record<GroupCode | PersonId, Pt>;
}
