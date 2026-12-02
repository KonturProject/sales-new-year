import type { Purchase } from '@/engine/purchase';
import type { Hung } from '@/engine/tree';

/** Облёт ёлки — часть часового показа (волна 2б, `src/square/show.ts`); здесь — выбор именных игрушек для свитков. */
/** Какие именные игрушки показать: сначала с записками, внутри — новые раньше; не больше `n`. */
export function tourPicks(hung: readonly Hung[], purchases: readonly Purchase[], n = 5): number[] {
  const noted = new Set(purchases.filter((p) => (p.note ?? '').trim() !== '').map((p) => p.id));
  return hung
    .filter((h) => h.employeeId !== null)
    .sort((a, b) => Number(noted.has(b.purchaseId)) - Number(noted.has(a.purchaseId)) || b.purchaseId - a.purchaseId)
    .slice(0, n)
    .map((h) => h.purchaseId);
}
