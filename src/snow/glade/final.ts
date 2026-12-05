/** Шаги финала недели (замысел 4.3): награждение победителя, его возврат на место, общий «Фух!», пауза до новой недели. */
export type FinalStep = 'award' | 'back' | 'phew' | 'rest';

/** Порог не взял никто — награждения нет, финал идёт сразу с «Фух!». */
export function finalSteps(hasWinner: boolean): { step: FinalStep; ms: number }[] {
  const phew = [{ step: 'phew' as const, ms: 2600 }, { step: 'rest' as const, ms: 1200 }];
  return hasWinner ? [{ step: 'award', ms: 4500 }, { step: 'back', ms: 900 }, ...phew] : phew;
}
