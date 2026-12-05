import { expect, test } from 'vitest';
import { finalSteps } from './final';

test('finalSteps: награждение, возврат, «Фух!», пауза; без победителя — сразу «Фух!»; весь финал до 10 с', () => {
  expect(finalSteps(true)).toEqual([
    { step: 'award', ms: 4500 }, { step: 'back', ms: 900 }, { step: 'phew', ms: 2600 }, { step: 'rest', ms: 1200 },
  ]);
  expect(finalSteps(false)).toEqual([{ step: 'phew', ms: 2600 }, { step: 'rest', ms: 1200 }]);
  expect(finalSteps(true).reduce((a, s) => a + s.ms, 0)).toBeLessThanOrEqual(10_000);
});
