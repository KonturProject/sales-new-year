/**
 * Финальная картина (спека финала, раздел 5, шаг 7): четверо в ряд перед ёлкой, маскоты полукругом за ними — левые
 * группы слева, правые справа, как домики на площади. Координаты — мир площади.
 */
import type { GroupCode } from '@/engine/types';
import { P, type Pt } from '../layout';

/** Люди финала по ролям (без имён): организатор игры, Круэлла (руководитель филиала), директор по продажам, продукт. */
export type PersonId = 'organizer' | 'lead' | 'sales' | 'product';
/** Порядок в ряду слева направо (решение Claude 17.12, владелец может переставить). */
export const PEOPLE: readonly PersonId[] = ['organizer', 'lead', 'sales', 'product'];

/** Ряд людей — кадр макета: по центру ёлки, перед заборчиком. */
const ROW = { y: 760, xs: [671, 781, 891, 1001] } as const;
/** Полукруг маскотов (кадр макета): верхний домик — дальше от зрителя, нижний — ближе к людям. */
const ARC: Record<GroupCode, readonly [number, number]> = {
  СР1: [500, 630], СР2: [570, 680], СР6: [630, 722],
  СР3: [1172, 630], СР5: [1102, 680], СР9: [1042, 722],
};

export function finalSpots(): { mascots: Record<GroupCode, Pt>; people: Record<PersonId, Pt> } {
  const mascots = Object.fromEntries(Object.entries(ARC).map(([g, xy]) => [g, P(xy[0], xy[1])])) as Record<GroupCode, Pt>;
  const people = Object.fromEntries(PEOPLE.map((id, i) => [id, P(ROW.xs[i]!, ROW.y)])) as Record<PersonId, Pt>;
  return { mascots, people };
}
