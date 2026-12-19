/**
 * Образы троих людей финала (спека 14.11): у каждой роли два наряда, выбор — в админке, хранится на сервере
 * (`finaleLook`). Подписи — роли, без имён. Чистые функции.
 */
export type FinaleRole = 'organizer' | 'sales' | 'product';
export type Look = 1 | 2;
export type FinaleLook = Record<FinaleRole, Look>;

export const FINALE_ROLES: readonly FinaleRole[] = ['organizer', 'sales', 'product'];
export const ROLE_TITLE: Record<FinaleRole, string> = { organizer: 'Организатор', sales: 'Директор по продажам', product: 'Продукт' };
export const DEFAULT_LOOK: FinaleLook = { organizer: 1, sales: 1, product: 1 };

/** Что угодно (снимок, черновик) → корректный выбор: только 1 и 2, недостающее — первый образ. */
export function lookOf(v: unknown): FinaleLook {
  const src = v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  return Object.fromEntries(FINALE_ROLES.map((r) => [r, src[r] === 2 ? 2 : 1])) as FinaleLook;
}
