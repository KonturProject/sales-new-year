import { ApiError, serverToday, type Snapshot } from '@/data/api';
import type { Facts } from '@/data/facts';
import { formatRub, parseRub, plural, rubNumber } from '@/engine/format';
import { candies, snowCardWeek, weekKop, type WeekKey } from '@/engine/snow';
import { CATALOG, colorOf, CURRENCY_OF, itemByCode, PLACE_SHOP, PLACE_TITLE, ROOM_PLACES, seriesOf, slotsOfTier, type CatalogItem, type RoomPlace, type Currency, type Tier } from '@/engine/catalog';
import { toyOfDayState, type ToyOfDayState } from '@/engine/toyOfDay';
import { isPresent, groupOn, type Employee } from '@/engine/staff';
import type { DateStr, GroupCode } from '@/engine/types';

export type CardState = 'buy' | 'poor' | 'closed' | 'owned';
export interface Card { item: CatalogItem; state: CardState; lack: number }

const MAX_PAYMENTS = 15;
const ASK_GUARD_MS = 500;

const closed = (s: Snapshot) => s.finale != null;
const shown = (n: number) => Math.max(0, n);

function card(item: CatalogItem, balance: number, s: Snapshot, owned = false): Card {
  if (closed(s)) return { item, state: 'closed', lack: 0 };
  if (owned) return { item, state: 'owned', lack: 0 };
  const lack = Math.max(0, item.price - balance);
  return { item, state: lack ? 'poor' : 'buy', lack };
}

/** Лавка: открытый ярус с наименьшим свободным местом, его свободные места и шесть игрушек яруса. */
export function treeCards(s: Snapshot, f: Facts, g: GroupCode): { tier: Tier | null; free: number[]; options: Card[]; balance: number } {
  const balance = shown(f.groups[g].balance.coins);
  const tier = ([1, 2, 3, 4, 5] as Tier[]).find((t) => t <= f.tree.opened && slotsOfTier(t).some((sl) => f.tree.free.includes(sl))) ?? null;
  if (tier === null) return { tier, free: [], options: [], balance };
  return {
    tier, balance,
    free: slotsOfTier(tier).filter((sl) => f.tree.free.includes(sl)),
    // шесть общих игрушек яруса и своя игрушка серии этого яруса (редкая — отдельной карточкой)
    options: CATALOG.filter((i) => i.tier === tier && (i.kind === 'common' || (i.kind === 'series' && i.group === g))).map((i) => card(i, balance, s)),
  };
}

/** Редкая игрушка серии группы: одна на всю игру (отменённая не в счёт), вешается на любое свободное место. */
export function rareCard(s: Snapshot, f: Facts, g: GroupCode): Card {
  const item = seriesOf(g).find((i) => i.kind === 'rare')!;
  const owned = s.purchases.some((p) => p.group === g && p.item === item.code && p.cancelledAt === null);
  return card(item, shown(f.groups[g].balance.coins), s, owned);
}

/** Игрушка дня: что сейчас с витриной Круэллы, карточка (только пока в продаже) и все свободные места ёлки. */
export function dayCard(s: Snapshot, f: Facts, g: GroupCode): { card: Card | null; state: ToyOfDayState; free: number[] } {
  const date = serverToday(s);
  const cfg = f.rank.cfg;
  const working = date >= cfg.startDate && date <= cfg.endDate && !cfg.nonWorking.includes(date);
  const state = toyOfDayState({ purchases: s.purchases, date, time: s.serverNow.slice(11, 16), working, overrides: s.toyOfDay ?? {} });
  const item = itemByCode(state.item)!;
  return { card: state.status === 'open' ? card(item, shown(f.groups[g].balance.coins), s) : null, state, free: f.tree.freeAll };
}

export function giftCards(s: Snapshot, f: Facts, g: GroupCode): Card[] {
  const balance = shown(f.groups[g].balance.coins);
  return CATALOG.filter((i) => i.shop === 'gift').map((i) => card(i, balance, s));
}


/** Комната (волна 2б): 10 мест по порядку, что стоит сейчас (вещь и цвет) и вещи места. «Уже стоит» решает страница по вещи и цвету. */
export function roomPlaces(s: Snapshot, f: Facts, g: GroupCode): { place: RoomPlace; title: string; currency: Currency; owned: { item: CatalogItem; color: number } | null; options: Card[] }[] {
  const view = f.groups[g];
  return ROOM_PLACES.map((place) => {
    const currency = CURRENCY_OF[PLACE_SHOP[place]];
    const balance = shown(view.balance[currency]);
    const have = view.house[place];
    const item = have ? itemByCode(have.item) : undefined;
    return {
      place, title: PLACE_TITLE[place], currency,
      owned: item && have ? { item, color: have.color } : null,
      options: CATALOG.filter((i) => i.place === place).map((i) => card(i, balance, s)),
    };
  });
}

/**
 * Тело запроса по ключу траты: `pay:1:<копейки>` (сумма входит в ключ: повтор после обрыва с той же суммой несёт тот же
 * `ref`, другая сумма — новая платёжка), `pay:-1`, `tree:код:место`, `gift:код`, `attic|cellar:код:цвет`.
 */
export function buyBody(key: string, c: { group: GroupCode; groupPin: string; employee: string; memo: string }, ref: string): { action: 'buy' | 'addPayment'; body: Record<string, unknown> } {
  const [kind, a, b] = key.split(':');
  if (kind === 'pay') return { action: 'addPayment', body: { group: c.group, groupPin: c.groupPin, delta: Number(a), ...(b ? { amount: Number(b) } : {}), ref } };
  const room = kind === 'attic' || kind === 'cellar';
  const named = kind === 'tree' && c.employee ? c.employee : null;
  const note = named ? c.memo.trim().slice(0, 60) : '';
  return {
    action: 'buy',
    body: {
      group: c.group, groupPin: c.groupPin, shop: kind, item: Number(a), slot: kind === 'tree' && b ? Number(b) : null,
      ...(room ? { color: b ? Number(b) : 0 } : {}), employeeId: named, ...(note ? { note } : {}), ref,
    },
  };
}

/** Сумма одной платёжки РГ: 1 коп. … 10 000 000 ₽ (`MAX_PAYMENT_KOP` в Code.gs). */
export const PAY_MAX_KOP = 1_000_000_000;

/** Сумма из поля платёжки: только целой строкой (решение владельца 04.12) и в пределах, иначе `null` — кнопка выключена. */
export function payKop(text: string): number | null {
  const kop = parseRub(text);
  return kop !== null && kop >= 1 && kop <= PAY_MAX_KOP ? kop : null;
}

export interface PaymentState {
  today: number;
  /** рубли группы за сегодня, копейки */
  todayKop: number;
  /** суммы сегодняшних платёжек, которые можно убрать (`paymentEntries`), по порядку */
  entries: number[];
  canAdd: boolean;
  canRemove: boolean;
  reason: string | null;
}

/** Платёжки группы за сегодня. Убрать можно только записи из `paymentEntries`: после правки координатора — только он. */
export function paymentState(s: Snapshot, g: GroupCode): PaymentState {
  const today = serverToday(s);
  const count = s.provisional.filter((p) => p.date === today && p.group === g).reduce((a, p) => a + p.count, 0);
  const todayKop = (s.money ?? []).filter((m) => m.date === today && m.group === g).reduce((a, m) => a + m.kop, 0);
  // сервер отдаёт записи за свой сегодняшний день; после полуночи снимок может не обновиться до первой записи — вчерашние не в счёт
  const entries = (s.paymentEntries ?? []).filter((e) => e.group === g && e.at.slice(0, 10) === today).map((e) => e.kop);
  const reason = closed(s) ? 'Игра окончена, лавка закрыта'
    : s.paymentsImportedThrough && s.paymentsImportedThrough >= today ? 'Этот день уже загружен из файла' : null;
  return { today: count, todayKop, entries, canAdd: !reason && count < MAX_PAYMENTS, canRemove: !reason && entries.length > 0, reason };
}

const PAYMENT_WORDS: [string, string, string] = ['платёжка', 'платёжки', 'платёжек'];

/**
 * Строка под кнопкой: «Сегодня: 12 500 · 8 900 · 3 000 ₽», когда все сегодняшние платёжки — свои и снимаемые; иначе
 * число и итог дня, а если есть что убрать — и последняя сумма.
 */
export function todayText(p: PaymentState): string {
  if (p.entries.length && p.entries.length === p.today) return `Сегодня: ${p.entries.map(rubNumber).join(' · ')}\u00a0₽`;
  if (!p.today) return 'Сегодня платёжек ещё нет';
  const total = `Сегодня: ${p.today} ${plural(p.today, PAYMENT_WORDS)}${p.todayKop ? ` на ${formatRub(p.todayKop)}` : ''}`;
  return p.entries.length ? `${total} · последняя ${formatRub(p.entries.at(-1)!)}` : total;
}

/** Карточка ёлки: оплаты группы с начала игры из плана на декабрь. */
export function treeCard(f: Facts, g: GroupCode): { paid: number; plan: number; pct: number } {
  const v = f.groups[g];
  return { paid: v.paid, plan: v.gameCents / 100, pct: v.wallet.percent };
}

export interface SnowCardView {
  n: 1 | 2 | 3;
  from: DateStr;
  to: DateStr;
  resultsOn: DateStr;
  phase: 'before' | 'running' | 'over';
  kop: number;
  planKop: number | null;
  pct: number | null;
  candies: number;
  leftKop: number | null;
}

/** Карточка Снегурочки: неделя по сегодняшней дате сервера, рубли группы за неделю и её план. */
export function snowCard(s: Snapshot, g: GroupCode): SnowCardView {
  const { week, phase } = snowCardWeek(serverToday(s));
  const kop = phase === 'before' ? 0 : weekKop(s.money ?? [], g, week.n);
  const planKop = s.snow?.plans[String(week.n) as WeekKey]?.[g] ?? null;
  const c = candies(kop, planKop);
  return {
    n: week.n, from: week.from, to: week.to, resultsOn: week.resultsOn, phase, kop,
    planKop: c ? planKop : null, pct: c?.pct ?? null, candies: c?.candies ?? 0, leftKop: c && planKop !== null ? Math.max(0, planKop - kop) : null,
  };
}

const short = (d: DateStr) => `${d.slice(8)}.${d.slice(5, 7)}`;
const CANDY_WORDS: [string, string, string] = ['конфета', 'конфеты', 'конфет'];

/** Тексты карточки Снегурочки. */
export function snowCardText(v: SnowCardView): { title: string; amount: string; pct: string; candies: string; note: string } {
  const planned = v.planKop !== null && v.pct !== null;
  const note = v.phase === 'before' ? `Игра начнётся ${short(v.from)}`
    : v.phase === 'over' ? 'Игра окончена — спасибо!'
      : !planned ? 'План недели ещё не задан'
        : v.pct! >= 100 ? 'План недели выполнен!'
          : `до плана ${formatRub(v.leftKop ?? 0)}`;
  return {
    title: `Снегурочка · неделя ${v.n} (${short(v.from)}–${short(v.to)})`,
    amount: planned ? `${formatRub(v.kop)} из ${formatRub(v.planKop!)}` : formatRub(v.kop),
    pct: planned ? `${Math.floor(v.pct!)}%` : '—',
    candies: planned ? `🍬 ${v.candies} ${plural(v.candies, CANDY_WORDS)}` : '🍬 —',
    note,
  };
}

/** Кому можно посвятить игрушку: свои, на месте сегодня, не скрытые из рейтинга. */
export function employeesOf(s: Snapshot, g: GroupCode): Employee[] {
  const today = serverToday(s);
  return s.staff
    .filter((e) => groupOn(e, today) === g && isPresent(e, today, s.absences) && !e.hiddenFromRating)
    .sort((a, b) => a.name.localeCompare(b.name, 'ru'));
}

const WORD: Record<Currency, [string, string, string]> = {
  coins: ['монету', 'монеты', 'монет'], flakes: ['снежинку', 'снежинки', 'снежинок'], keys: ['ключик', 'ключика', 'ключиков'],
};
/** 1 монету, 2 монеты, 5 монет. */
export function amount(n: number, c: Currency): string {
  const [one, few, many] = WORD[c];
  const m10 = n % 10, m100 = n % 100;
  return `${n} ${m10 === 1 && m100 !== 11 ? one : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? few : many}`;
}

/** Записка к именной игрушке: как `NOTE_MAX` и проверка в `buyAction_` (Code.gs) — до 60 знаков, в таблице не формула. */
export function noteError(text: string): string | null {
  const t = text.trim();
  if (t.length > 60) return 'Записка длиннее 60 знаков';
  if (/^[=+\-@]/.test(t)) return 'Записка не может начинаться с = + − @';
  return null;
}

/**
 * Куда повесить игрушку дня или редкую: на выбранное свободное место. Ёлка полная — место не выбирают: сервер требует
 * номер 1…66, а движок без свободных мест кладёт игрушку подарком под ёлку.
 */
export function anywhereTarget(free: readonly number[], slot: number | null): { slot: number; gift: boolean } | null {
  if (!free.length) return { slot: 1, gift: true };
  return slot !== null && free.includes(slot) ? { slot, gift: false } : null;
}

export function confirmText(item: CatalogItem, o: { tier?: number; slot?: number; gift?: boolean; employee?: string; note?: string; color?: number; replaces?: { item: CatalogItem; color: number } | null }): string {
  const price = amount(item.price, CURRENCY_OF[item.shop]);
  const who = `${o.employee ? ` Посвящение: ${o.employee}` : ''}${o.employee && o.note ? `; записка: «${o.note}»` : ''}`;
  switch (item.shop) {
    case 'tree':
      if (o.gift && (item.kind === 'day' || item.kind === 'rare')) return `Купить ${item.kind === 'day' ? 'игрушку дня' : 'редкую'} «${item.name}» за ${price}? Ёлка полная — она ляжет подарком под ёлку.`;
      if (item.kind === 'day') return `Повесить игрушку дня «${item.name}» за ${price} на место ${o.slot}?${who}`;
      if (item.kind === 'rare') return `Повесить редкую «${item.name}» за ${price} на место ${o.slot}?${who}`;
      return `Повесить «${item.name}» за ${price} на ${o.tier}-й ярус?${who}`;
    case 'gift': return `Положить под ёлку «${item.name}» за ${price}?`;
    case 'attic':
    case 'cellar': {
      const color = colorOf(item, o.color ?? 0).name;
      if (o.replaces?.item.code === item.code) return `Перекрасить «${item.name}» в ${color} за ${price}?`;
      const tail = o.replaces ? ` Заменит «${o.replaces.item.name}».` : '';
      return `Поставить на место «${PLACE_TITLE[item.place!]}» «${item.name}» (${color}) за ${price}?${tail}`;
    }
  }
}

export function buyError(e: unknown): string {
  if (!(e instanceof ApiError)) return 'Ошибка сервера, повторите позже';
  switch (e.code) {
    case 'finished': return 'Игра окончена, лавка закрыта';
    case 'network': return 'Нет связи. Нажмите ещё раз: повтор не спишет дважды';
    case 'bad_request': return 'Данные устарели, страница обновлена. Проверьте и повторите';
    case 'invalid_pin': return 'PIN сменился. Войдите заново';
    case 'locked': return 'Вход заблокирован после неверных попыток, подождите 10 минут';
    case 'taken': return 'Игрушку дня уже купила другая группа';
    case 'gone': return 'Игрушка дня уже ушла — новая завтра';
    case 'changed': return 'Игрушку дня сменили — посмотрите новую';
    case 'owned': return 'Эта редкая игрушка у группы уже есть';
    default: return 'Ошибка сервера, повторите позже';
  }
}

/** Ответ на вопрос засчитывается не раньше чем через 500 мс: иначе это второй щелчок двойного нажатия по карточке. */
export const askAccepted = (shownAt: number, clickedAt: number) => clickedAt - shownAt >= ASK_GUARD_MS;
