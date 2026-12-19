import { expect, test } from 'vitest';
import { DEFAULT_LOOK, FINALE_ROLES, lookOf, ROLE_TITLE } from './looks';

test('образы (спека 14.11): три роли с подписями-ролями, по умолчанию первый образ', () => {
  expect(FINALE_ROLES).toEqual(['organizer', 'sales', 'product']);
  expect(ROLE_TITLE).toEqual({ organizer: 'Организатор', sales: 'Директор по продажам', product: 'Продукт' });
  expect(DEFAULT_LOOK).toEqual({ organizer: 1, sales: 1, product: 1 });
});

test('lookOf: пусто и мусор — все первые; неполный — недостающие первые; только 1 и 2', () => {
  for (const v of [null, undefined, 'x', 42, [2, 2, 2], {}]) expect(lookOf(v)).toEqual({ organizer: 1, sales: 1, product: 1 });
  expect(lookOf({ sales: 2 })).toEqual({ organizer: 1, sales: 2, product: 1 });
  expect(lookOf({ organizer: 2, sales: 3, product: '2', lead: 2 })).toEqual({ organizer: 2, sales: 1, product: 1 });
  expect(lookOf({ organizer: 2, sales: 2, product: 2 })).toEqual({ organizer: 2, sales: 2, product: 2 });
});
