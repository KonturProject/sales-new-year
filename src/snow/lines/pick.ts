import type { GroupCode } from '../../engine/types';
import { LINES, type Line, type LineRole, type LineTrigger } from './lines';

/** Факты говорящей: её группа, кабинет ли это её группы, конфет за неделю (= % плана; null — плана нет). */
export interface LineFacts {
  group: GroupCode;
  own: boolean;
  candies: number | null;
}

/** Сколько последних реплик не повторяется. */
export const RECENT = 10;

const MIN: Partial<Record<LineTrigger, number>> = { near: 90, plan: 100, over: 150 };

const condHolds = (l: Line, f: LineFacts): boolean => {
  if (l.cond === 'own') return f.own;
  if (l.cond === 'lowHalf') return f.candies !== null && f.candies < 50;
  if (l.cond === 'empty') return f.candies === 0;
  return true;
};

/** Реплика по поводу и роли, верная по фактам и не из последних RECENT; подходящих нет — null. Чистая: случайность — rnd. */
export function pickLine(trigger: LineTrigger, role: LineRole, f: LineFacts, recent: readonly number[], rnd: () => number): Line | null {
  const min = MIN[trigger];
  if (min !== undefined && (f.candies === null || f.candies < min)) return null;
  const fit = LINES.filter(
    (l) =>
      l.triggers.includes(trigger) &&
      (l.role === role || l.role === 'any') &&
      (l.group === null || l.group === f.group) &&
      condHolds(l, f) &&
      !recent.includes(l.id),
  );
  if (!fit.length) return null;
  return fit[Math.min(fit.length - 1, Math.floor(rnd() * fit.length))];
}

/** Наибольший порог 150 / 100 / 90, пересечённый ростом from → to; не пересечён — null. */
export function thresholdOf(from: number, to: number): 'near' | 'plan' | 'over' | null {
  for (const [t, kind] of [[150, 'over'], [100, 'plan'], [90, 'near']] as const) if (from < t && t <= to) return kind;
  return null;
}
