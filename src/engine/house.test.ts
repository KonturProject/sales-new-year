import { expect, test } from 'vitest';
import { buy, thing } from './testkit';
import { houseState } from './house';

test('old exterior codes land in room places: неотменённые — на своих местах цветом 0, отменённая не появляется', () => {
  const state = houseState('СР2', [
    thing(1, 'СР2', 201),
    thing(2, 'СР2', 309),
    thing(3, 'СР2', 314, { cancelledAt: '2026-12-03T12:00:00+03:00' }),
    thing(4, 'СР1', 315),
  ]);
  expect(state).toEqual({ wall: { purchaseId: 1, item: 201, color: 0 }, fireplace: { purchaseId: 2, item: 309, color: 0 } });
});

test('цвет покупки и замена: новая вещь места заменяет прежнюю вместе с цветом', () => {
  const state = houseState('СР3', [thing(1, 'СР3', 314, { color: 2 }), thing(2, 'СР3', 315, { color: 4 }), buy(3, 'СР3', 1, 5)]);
  expect(state).toEqual({ sofa: { purchaseId: 2, item: 315, color: 4 } });
});
