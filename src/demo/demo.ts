import type { Snapshot } from '@/data/api';
import { workingDaysBetween } from '@/engine/calendar';
import { CATALOG, DAY_PRICE, itemByCode, TIERS, slotsOfTier, CURRENCY_OF, type CatalogItem } from '@/engine/catalog';
import { toyOfDayItem } from '@/engine/toyOfDay';
import { defaultConfig as cfg } from '@/engine/config';
import { wallet } from '@/engine/coins';
import type { FunnelDay } from '@/engine/evaluate';
import { groupNorms, groupPlan } from '@/engine/evaluate';
import type { Purchase } from '@/engine/purchase';
import type { MoneyDay, SnowSettings } from '@/engine/snow';
import type { Employee } from '@/engine/staff';
import { treeState } from '@/engine/tree';
import { GROUPS, type DateStr, type GroupCode } from '@/engine/types';

/** Витрины: экран и проверки показывают по ним все состояния игры (`?demo=…`). ФИО выдуманные. */
export const DEMOS = ['start', 'early', 'middle', 'late', 'full', 'weekend', 'grinch', 'finale', 'empty'] as const;
export type DemoName = (typeof DEMOS)[number];

const NOW: Record<DemoName, string> = {
  start: '2026-12-01T09:30', early: '2026-12-03T15:00', middle: '2026-12-10T16:40', late: '2026-12-24T17:30', full: '2026-12-29T19:00',
  weekend: '2026-12-12T13:00', grinch: '2026-12-10T13:00', finale: '2026-12-30T13:00', empty: '2026-12-10T10:00',
};
/** Темп к плану: «full» — сильный декабрь, чтобы ёлка заполнилась. */
const PACE: Partial<Record<DemoName, number>> = { full: 1.25, finale: 1.25 };

const HEADCOUNT: Record<GroupCode, number> = { СР1: 10, СР2: 7, СР3: 10, СР5: 11, СР6: 6, СР9: 9 };
/** Доля плана, которую группа делает к концу месяца (как ноябрь: от 54 до 135 %). */
const STRENGTH: Record<GroupCode, number> = { СР1: 0.6, СР2: 0.95, СР3: 1.3, СР5: 0.85, СР6: 1.0, СР9: 1.2 };
const PLAN = 6;

/** Детерминированный генератор (mulberry32). */
function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const iso = (d: DateStr, hhmm: string) => `${d}T${hhmm}:00+03:00`;

/** Сумма счёта демо: целые рубли от 5 000 до 45 000, по ключу всегда одна и та же (FNV-1a). */
export function demoKop(key: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 0x01000193) >>> 0;
  return (5000 + (h % 40001)) * 100;
}

/** Выдуманный план недели у всех групп (345 678 ₽) и порог первой недели 50 %; настоящие планы — только в админке. */
export const DEMO_SNOW: SnowSettings = {
  plans: Object.fromEntries((['1', '2', '3'] as const).map((w) => [w, Object.fromEntries(GROUPS.map((g) => [g, 34_567_800]))])) as SnowSettings['plans'],
  threshold: { 1: 50, 2: null, 3: null },
  closed: {},
};

export function demoSnapshot(name: DemoName): Snapshot {
  const now = iso(NOW[name].slice(0, 10), NOW[name].slice(11));
  const today = now.slice(0, 10);
  const base: Snapshot = {
    version: 1, serverNow: now, funnelThrough: null, paymentsImportedThrough: null, config: {}, configChanges: [],
    staff: [], absences: [], payments: [], provisional: [], funnel: [], corrections: [], purchases: [], grants: [],
    lastPaymentAt: null, grinch: { auto: true, quietMin: 120, commands: [] }, finale: null, finaleText: null,
    finaleLook: null, finaleDirector: null, commands: [],
  };
  if (name === 'empty') return base;

  const staff: Employee[] = GROUPS.flatMap((group) => Array.from({ length: HEADCOUNT[group] }, (_, i): Employee => ({
    id: `${group}-${i + 1}`, name: `Тест ${group}-${i + 1}`, shortName: `Тест ${group}-${i + 1}`, group, hireDate: null, fireDate: null,
    baseLevel: 'experienced', hiddenFromRating: false, transfers: [], paymentPlan: PLAN,
  })));
  const days = workingDaysBetween(cfg.startDate, today, cfg);
  const official = days.filter((d) => d < today);
  const rnd = random(name.length * 7919);
  const pace = PACE[name] ?? 1;

  // оплаты: дневной план группы × сила × шум; официальные — строками по вчера, сегодня — предварительно
  const payments: Snapshot['payments'] = [];
  const provisional: Snapshot['provisional'] = [];
  const paidByDay: Record<GroupCode, Record<DateStr, number>> = Object.fromEntries(GROUPS.map((g) => [g, {}])) as never;
  let invoice = 1;
  for (const g of GROUPS) {
    const people = staff.filter((e) => e.group === g);
    let carry = 0;
    for (const d of days) {
      carry += (people.length * PLAN * STRENGTH[g] * pace) / 22 * (0.4 + rnd() * 1.2);
      const n = d === today ? Math.floor(carry * 0.5) : Math.floor(carry);
      carry -= n;
      paidByDay[g][d] = n;
      if (d === today) { if (n) provisional.push({ date: d, group: g, count: n }); continue; }
      for (let i = 0; i < n; i++) payments.push({ date: d, group: g, author: people[(invoice + i) % people.length]!.name, invoice: `D-${invoice++}` });
    }
  }
  const funnel: FunnelDay[] = official.flatMap((date) => staff.map((e) => ({
    employeeId: e.id, date,
    quality: Math.round(4 * (0.8 + rnd() * 0.5)),
    long: Math.round(1.5 * (0.8 + rnd() * 0.9)),
  })));

  // рубли: сумма demoKop счетов дня; сегодня — по записи на каждую предварительную платёжку
  const paymentEntries = provisional.flatMap((p) => Array.from({ length: p.count }, (_, i) => ({ group: p.group, at: iso(today, '15:10'), kop: demoKop(`${p.group}-${i}`) })));
  const kopByDay = new Map<string, MoneyDay>();
  const add = (date: DateStr, group: GroupCode, kop: number) => {
    const m = kopByDay.get(`${date}|${group}`) ?? { date, group, kop: 0 };
    m.kop += kop;
    kopByDay.set(`${date}|${group}`, m);
  };
  for (const p of payments) add(p.date, p.group, demoKop(p.invoice));
  for (const e of paymentEntries) add(today, e.group, e.kop);
  const money = [...kopByDay.values()].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : GROUPS.indexOf(a.group) - GROUPS.indexOf(b.group)));

  const snap: Snapshot = {
    ...base, staff, payments, provisional, funnel,
    funnelThrough: official.at(-1) ?? null, paymentsImportedThrough: official.at(-1) ?? null,
    snow: DEMO_SNOW, money, paymentEntries,
  };
  snap.purchases = retime(shop(snap, days, rnd), now);
  if (name === 'grinch') snap.lastPaymentAt = iso(today, '10:30');
  else if (provisional.length) snap.lastPaymentAt = iso(today, '15:10');
  if (name === 'finale') snap.finale = { cutoff: '2026-12-29', at: now };
  return snap;
}

/**
 * Время покупок: внутри дня — по порядку номеров, с 10:05 до 17:50; сегодня — не позже «сейчас» (позже ещё не купили:
 * такие покупки убираются, они последние по номерам).
 */
function retime(list: Purchase[], now: string): Purchase[] {
  const today = now.slice(0, 10);
  const minutes = (iso: string) => Number(iso.slice(11, 13)) * 60 + Number(iso.slice(14, 16));
  const out: Purchase[] = [];
  const byDay = new Map<DateStr, Purchase[]>();
  for (const p of [...list].sort((a, b) => a.id - b.id)) byDay.set(p.date, [...(byDay.get(p.date) ?? []), p]);
  for (const [d, day] of byDay) {
    const from = 10 * 60 + 5;
    const to = d === today ? Math.min(17 * 60 + 50, minutes(now) - 3) : 17 * 60 + 50;
    if (to <= from) continue;
    day.forEach((p, i) => {
      const m = Math.round(from + ((to - from) * (i + 1)) / (day.length + 1));
      out.push({ ...p, at: iso(d, `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`) });
    });
  }
  return out;
}

/** Покупки «как вели бы себя РГ»: каждый рабочий день группа тратит, что накопила, на ёлку, чердак и подвал. */
function shop(s: Snapshot, days: DateStr[], rnd: () => number): Purchase[] {
  const out: Purchase[] = [];
  const spent: Record<GroupCode, Record<'coins' | 'flakes' | 'keys', number>> = Object.fromEntries(GROUPS.map((g) => [g, { coins: 0, flakes: 0, keys: 0 }])) as never;
  const toys = CATALOG.filter((i) => i.shop === 'tree' && (i.kind === 'common' || i.kind === 'series'));
  // записки РГ к именным игрушкам (волна 2а) — выдуманные
  const NOTES = ['За лучший старт месяца!', 'Спасибо за терпение и юмор', 'Наша звезда переговоров', 'За первую оплату декабря', 'С тобой не страшен ни один отказ'];
  const things = CATALOG.filter((i) => i.shop === 'attic' || i.shop === 'cellar');
  const owned: Record<GroupCode, Set<string>> = Object.fromEntries(GROUPS.map((g) => [g, new Set<string>()])) as never;
  let id = 1;
  for (const [n, d] of days.entries()) {
    const cut = { ...s, payments: s.payments.filter((p) => p.date <= d), provisional: s.provisional.filter((p) => p.date <= d), funnel: s.funnel.filter((f) => f.date < d) };
    for (const g of GROUPS) {
      let paid = 0;
      for (const p of cut.payments) if (p.group === g) paid++;
      for (const p of cut.provisional) if (p.group === g) paid += p.count;
      const norms = groupNorms(g, s.staff, s.absences, () => cfg, cfg);
      let q = 0, l = 0;
      for (const f of cut.funnel) if (f.employeeId.startsWith(g)) { q += f.quality; l += f.long; }
      const w = wallet({ paid, gameCents: groupPlan(g, d, s.staff, s.absences, () => cfg, cfg).gameCents, quality: q, qualityNorm: norms.quality, long: l, longNorm: norms.long });
      const left = { coins: w.coins - spent[g].coins, flakes: w.flakes - spent[g].flakes, keys: w.keys - spent[g].keys };
      const buy = (item: CatalogItem, slot: number | null) => {
        const cur = CURRENCY_OF[item.shop];
        left[cur] -= item.price; spent[g][cur] += item.price;
        const hh = String(10 + ((id * 7) % 8)).padStart(2, '0');
        const employeeId = item.shop === 'tree' && rnd() < 0.5 ? `${g}-${1 + Math.floor(rnd() * 6)}` : null;
        const note = employeeId && rnd() < 0.4 ? NOTES[Math.floor(rnd() * NOTES.length)]! : null;
        out.push({ id: id++, at: iso(d, `${hh}:${String((id * 13) % 60).padStart(2, '0')}`), date: d, group: g, shop: item.shop, item: item.code, slot, employeeId, cancelledAt: null, ...(note ? { note } : {}) });
      };
      for (let guard = 0; guard < 6; guard++) {
        const t = treeState(out);
        const tier = t.full ? null : TIERS.find((x) => x <= t.opened && slotsOfTier(x).some((sl) => t.free.includes(sl)));
        // общие игрушки яруса и своя серия группы (кроме редкой)
        const choices = tier ? toys.filter((i) => i.tier === tier && i.price <= left.coins && (i.kind === 'common' || i.group === g)) : [];
        if (!choices.length) break;
        const item = choices[Math.floor(rnd() * choices.length)]!;
        const free = slotsOfTier(tier!).filter((sl) => t.free.includes(sl));
        buy(item, free[Math.floor(rnd() * free.length)]!);
      }
      // игрушка дня прошедших дней: её покупает одна группа по очереди; сегодняшняя остаётся на витрине
      if (g === GROUPS[n % GROUPS.length] && n < days.length - 1 && left.coins >= DAY_PRICE) {
        const free = treeState(out).freeAll;
        if (free.length) buy(itemByCode(toyOfDayItem(d, {}))!, free[Math.floor(rnd() * free.length)]!);
      }
      if (n % 2 === 1) {
        for (const shopName of ['attic', 'cellar'] as const) {
          const cur = CURRENCY_OF[shopName];
          const fresh = things.filter((i) => i.shop === shopName && !owned[g].has(i.place!) && i.price <= left[cur]);
          if (!fresh.length) continue;
          const item = fresh[Math.floor(rnd() * fresh.length)]!;
          owned[g].add(item.place!);
          buy(item, null);
        }
      }
    }
  }
  return out;
}
