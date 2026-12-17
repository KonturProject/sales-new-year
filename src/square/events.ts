import type { ScreenCommand, Snapshot } from '@/data/api';
import { buildFacts, grinchOf, type Facts } from '@/data/facts';
import { TIER_SIZES, TIERS } from '@/engine/catalog';
import type { GrinchState } from '@/engine/grinch';
import type { Purchase } from '@/engine/purchase';
import { GROUPS, type DateStr, type GroupCode } from '@/engine/types';

/** Сцена, которую экран должен показать. Цифры на экране меняются по фактам, события — только картинка. */
export type SceneEvent =
  | { kind: 'finale' }
  | { kind: 'payment'; group: GroupCode; added: number }
  | { kind: 'purchase'; purchase: Purchase; slot: number | null }
  | { kind: 'grinchSteal'; purchaseId: number }
  | { kind: 'grinchGarland'; tier: number }
  | { kind: 'grinchReturn'; hero: GroupCode | null }
  | { kind: 'tier'; tier: number }
  | { kind: 'week'; n: number; winners: GroupCode[] }
  | { kind: 'morning'; flakes: Record<GroupCode, number>; keys: Record<GroupCode, number> }
  | { kind: 'command'; command: ScreenCommand['kind']; group: GroupCode | null }
  /** часовой показ (волна 2б): комнаты, лавка, облёт ёлки; ставит сам экран по часам, не разница снимков */
  | { kind: 'show' };

/** Что экран видит в момент: снимок, факты на сегодня и Гринч на часы сервера. */
export interface View {
  snapshot: Snapshot;
  facts: Facts;
  grinch: GrinchState;
  today: DateStr;
}

/** Вид на момент `nowIso` (часы сервера): пересчитывается на каждый снимок и раз в 30 с — Гринч и сутки идут по часам. */
export function viewOf(snapshot: Snapshot, nowIso: string): View {
  const today = nowIso.slice(0, 10);
  const facts = buildFacts(snapshot, today);
  return { snapshot, facts, grinch: grinchOf(snapshot, facts, nowIso), today };
}

const byGroup = (fn: (g: GroupCode) => number) => Object.fromEntries(GROUPS.map((g) => [g, fn(g)])) as Record<GroupCode, number>;

/** Покупка, которую показываем сценой: сегодняшняя и не отменённая. */
const showable = (p: Purchase, today: DateStr) => p.date === today && p.cancelledAt === null;

function purchaseEvent(p: Purchase, facts: Facts): SceneEvent {
  return { kind: 'purchase', purchase: p, slot: facts.tree.hung.find((h) => h.purchaseId === p.id)?.slot ?? null };
}

const fullTiers = (f: Facts) => TIERS.filter((t) => (f.tree.filled[t - 1] ?? 0) >= TIER_SIZES[t - 1]!);
const pranked = (g: GrinchState) => g.stolen.length > 0 || g.garlandOff !== null;

function provisionalToday(s: Snapshot, today: DateStr): Record<GroupCode, number> {
  const counts = byGroup(() => 0);
  for (const p of s.provisional) if (p.date === today) counts[p.group] = p.count;
  return counts;
}

/**
 * События между двумя соседними видами. Первый вид (`prev = null`) — базовая линия: всё на местах без сцен, кроме
 * сегодняшних покупок после той, что экран показал последней (`seen`). Смена дня — тоже базовая линия.
 */
export function diff(prev: View | null, next: View, seen: { purchaseId: number | null }): SceneEvent[] {
  if (!prev) {
    if (seen.purchaseId === null) return [];
    return next.snapshot.purchases
      .filter((p) => p.id > seen.purchaseId! && showable(p, next.today))
      .sort((a, b) => a.id - b.id)
      .map((p) => purchaseEvent(p, next.facts));
  }
  if (prev.today !== next.today) return [];

  const events: SceneEvent[] = [];
  const a = prev.snapshot;
  const b = next.snapshot;

  if (!a.finale && b.finale) events.push({ kind: 'finale' });

  const known = new Set(a.purchases.map((p) => p.id));
  for (const p of [...b.purchases].sort((x, y) => x.id - y.id)) {
    if (!known.has(p.id) && showable(p, next.today)) events.push(purchaseEvent(p, next.facts));
  }

  // платёжки — рост сегодняшних предварительных чисел; импорт за прошлые дни их не трогает
  const before = provisionalToday(a, prev.today);
  const after = provisionalToday(b, next.today);
  const paid: GroupCode[] = [];
  for (const g of GROUPS) {
    const added = after[g] - before[g];
    if (added > 0) {
      events.push({ kind: 'payment', group: g, added });
      paid.push(g);
    }
  }

  const wasFull = fullTiers(prev.facts);
  for (const t of fullTiers(next.facts)) if (!wasFull.includes(t)) events.push({ kind: 'tier', tier: t });

  for (const w of next.facts.weeks) {
    const old = prev.facts.weeks.find((x) => x.n === w.n);
    if (w.decided && !old?.decided && w.winners.length) events.push({ kind: 'week', n: w.n, winners: w.winners });
  }

  // Гринч — после итогов недели: гирлянда сначала загорается в сцене недели, потом он её гасит (07.12 было наоборот).
  // Новые кражи и гирлянда; всё вернулось — возврат (герой — группа платёжки, иначе часы или админ)
  for (const id of next.grinch.stolen) if (!prev.grinch.stolen.includes(id)) events.push({ kind: 'grinchSteal', purchaseId: id });
  if (prev.grinch.garlandOff === null && next.grinch.garlandOff !== null) events.push({ kind: 'grinchGarland', tier: next.grinch.garlandOff });
  if (pranked(prev.grinch) && !pranked(next.grinch)) {
    const paymentMoved = (b.lastPaymentAt ?? '') > (a.lastPaymentAt ?? '');
    events.push({ kind: 'grinchReturn', hero: paymentMoved ? paid[0] ?? null : null });
  }

  if (b.funnelThrough !== a.funnelThrough) {
    const flakes = byGroup((g) => next.facts.groups[g].wallet.flakes - prev.facts.groups[g].wallet.flakes);
    const keys = byGroup((g) => next.facts.groups[g].wallet.keys - prev.facts.groups[g].wallet.keys);
    if (GROUPS.some((g) => flakes[g] > 0 || keys[g] > 0)) events.push({ kind: 'morning', flakes, keys });
  }

  const lastCommand = Math.max(0, ...a.commands.map((c) => c.id));
  for (const c of [...b.commands].sort((x, y) => x.id - y.id)) {
    if (c.id > lastCommand) events.push({ kind: 'command', command: c.kind, group: c.group });
  }
  // финал провели или отменили: Гринч и последняя неделя меняются вместе с ним — это не их сцены. Возврат украденного
  // и гирлянда последней недели — шаг 4 церемонии; после отмены Гринч просто снова по часам, без краж задним числом.
  if (!a.finale !== !b.finale) {
    const last = next.facts.weeks.length;
    return events.filter((e) => !GRINCH_EVENT.has(e.kind) && !(e.kind === 'week' && e.n === last));
  }
  return events;
}

const GRINCH_EVENT: ReadonlySet<SceneEvent['kind']> = new Set(['grinchSteal', 'grinchGarland', 'grinchReturn']);
