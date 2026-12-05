import { h } from '@/admin/dom';
import type { Snapshot } from '@/data/api';
import type { Facts } from '@/data/facts';
import type { Currency } from '@/engine/catalog';
import { formatRub, parseRub, RUB_HINT } from '@/engine/format';
import { snowEvents, type SnowFeed, type SnowWeekN } from '@/engine/snow';
import type { GroupCode } from '@/engine/types';
import { createMiniGlade } from '@/snow/mini';
import { gladeView, snowFeed } from '@/snow/view';
import { paymentState, PAY_MAX_KOP, payKop, snowCard, snowCardText, todayText, treeCard, type PaymentState } from './model';

/** Чем кончилась трата: записана, сервер отказал или связь оборвалась, РГ передумал или идёт другая трата. */
export type PayOutcome = 'ok' | 'failed' | 'cancelled';

const CURRENCY_TITLE: Record<Currency, string> = { coins: 'Монеты', flakes: 'Снежинки', keys: 'Ключики' };
const CURRENCIES: Currency[] = ['coins', 'flakes', 'keys'];
const MORNING = 'Утром файл оплат заменит эти числа официальными.';
const RANGE_HINT = `Сумма платёжки — от 0,01\u00a0₽ до ${formatRub(PAY_MAX_KOP)}`;

/** Полоса прогресса: заполнение — процент, не больше 100. */
function meter(label: string): { el: HTMLElement; set(pct: number | null): void } {
  const fill = h('i');
  const el = h('div', { class: 'meter', role: 'progressbar', 'aria-label': label, 'aria-valuemin': 0, 'aria-valuemax': 100 }, fill);
  return {
    el,
    set(pct) {
      const p = pct === null ? 0 : Math.max(0, Math.min(100, pct));
      fill.style.width = `${p}%`;
      el.setAttribute('aria-valuenow', String(Math.floor(p)));
    },
  };
}

/** «42» или «42,5»: план оплат на декабрь в сотых. */
const planText = (plan: number) => (Number.isInteger(plan) ? String(plan) : plan.toFixed(1).replace('.', ','));

/**
 * Блок Снегурочек в кабинете РГ (вариант B): слева карточка ёлки, карточка Снегурочки и платёжка с суммой, справа
 * миниатюра поляны. DOM строится один раз; `update` меняет тексты, полосы и доступность кнопок, а набранную сумму,
 * курсор и фокус не трогает — опрос раз в 15 с их не сбивает.
 */
export function createSnowBlock(o: {
  group: GroupCode;
  pay(kop: number): Promise<PayOutcome>;
  remove(lastKop: number): Promise<PayOutcome>;
}): { el: HTMLElement; update(s: Snapshot, f: Facts, busy: boolean): void } {
  // карточка ёлки
  const treeCount = h('p', { class: 'snow-big', 'data-tree-count': '' });
  const treeMeter = meter('Ёлка: процент плана на декабрь');
  const treePct = h('span', { class: 'snow-pct' });
  const coins = Object.fromEntries(CURRENCIES.map((c) => [c, h('b')])) as Record<Currency, HTMLElement>;
  const treeEl = h('section', { class: 'snow-card tree-card', 'data-tree-card': '' },
    h('h2', {}, 'Ёлка · план на декабрь'),
    treeCount,
    h('div', { class: 'meter-row' }, treeMeter.el, treePct),
    h('div', { class: 'wallet' }, ...CURRENCIES.map((c) => h('div', { class: `coin ${c}` }, coins[c], h('span', {}, CURRENCY_TITLE[c])))));

  // карточка Снегурочки
  const snowTitle = h('h2', {});
  const snowAmount = h('p', { class: 'snow-big', 'data-snow-amount': '' });
  const snowMeter = meter('Снегурочка: процент плана недели');
  const snowPct = h('span', { class: 'snow-pct' });
  const snowCandies = h('p', { class: 'snow-candies' });
  const snowNote = h('p', { class: 'muted' });
  const snowEl = h('section', { class: 'snow-card', 'data-snow-card': '' },
    snowTitle, snowAmount, h('div', { class: 'meter-row' }, snowMeter.el, snowPct), snowCandies, snowNote);

  // платёжка
  const input = h('input', {
    type: 'text', inputmode: 'decimal', autocomplete: 'off', placeholder: 'например, 12500', 'data-pay-amount': '',
    'aria-label': 'Сумма, ₽', 'aria-describedby': 'pay-hint',
  });
  const hint = h('p', { class: 'pay-hint', id: 'pay-hint', 'data-pay-hint': '', 'aria-live': 'polite' });
  const addBtn = h('button', { type: 'submit', class: 'primary' }, 'Пришла платёжка');
  const removeBtn = h('button', { type: 'button', 'data-pay-remove': '' }, 'Убрать последнюю');
  const today = h('p', { class: 'pay-today', 'data-pay-today': '' });
  const why = h('p', { class: 'muted' });

  let state: PaymentState | null = null;
  let busy = false;
  let sending = false;

  /** Кнопки и подсказка — по полю, последнему снимку и идущей трате. */
  function refresh(): void {
    const text = input.value;
    const kop = payKop(text);
    const bad = text.trim() !== '' && kop === null;
    input.classList.toggle('bad', bad);
    input.setAttribute('aria-invalid', String(bad));
    hint.hidden = !bad;
    hint.textContent = !bad ? '' : parseRub(text) === null ? RUB_HINT : RANGE_HINT;
    addBtn.disabled = kop === null || !state?.canAdd || busy || sending;
    removeBtn.disabled = !state?.canRemove || busy || sending;
  }

  async function submit(): Promise<void> {
    const kop = payKop(input.value);
    if (kop === null || addBtn.disabled) return;
    sending = true;
    refresh();
    try {
      if ((await o.pay(kop)) === 'ok') input.value = '';
    } finally {
      sending = false;
      refresh();
    }
  }

  async function removeLast(): Promise<void> {
    const last = state?.entries.at(-1);
    if (last === undefined || removeBtn.disabled) return;
    sending = true;
    refresh();
    try {
      await o.remove(last);
    } finally {
      sending = false;
      refresh();
    }
  }

  input.addEventListener('input', refresh);
  removeBtn.addEventListener('click', () => void removeLast());
  const form = h('form', {
    class: 'snow-card pay-form', 'data-pay-form': '',
    onsubmit: (e) => { e.preventDefault(); void submit(); },
  },
  h('h2', {}, 'Платёжка'),
  h('label', { class: 'pay-label' }, 'Сумма, ₽', input),
  hint,
  addBtn,
  h('div', { class: 'pay-row' }, today, removeBtn),
  why);

  // справа — заглушка поляны той же высоты
  const mini = createMiniGlade({ onExpand: () => undefined });
  mini.setActive(true);
  const stage = h('section', { class: 'snow-stage', 'data-snow-stage': '' }, mini.el);
  /** Прошлый вход событий поляны; при смене недели — заново, без «фантомного» падения. */
  let prev: SnowFeed | null = null;
  let prevWeek: SnowWeekN | null = null;

  const el = h('section', { class: 'snow-block', 'data-snow-block': '' },
    h('div', { class: 'snow-left' }, treeEl, snowEl, form),
    stage);

  return {
    el,
    update(s, f, isBusy) {
      busy = isBusy;
      const t = treeCard(f, o.group);
      treeCount.textContent = `${t.paid} из ${planText(t.plan)} оплат`;
      treeMeter.set(t.pct);
      treePct.textContent = `${Math.floor(t.pct)}%`;
      const balance = f.groups[o.group].balance;
      for (const c of CURRENCIES) coins[c].textContent = String(Math.max(0, balance[c]));

      const v = snowCard(s, o.group);
      const text = snowCardText(v);
      snowTitle.textContent = text.title;
      snowAmount.textContent = text.amount;
      snowMeter.set(v.pct);
      snowPct.textContent = text.pct;
      snowCandies.textContent = text.candies;
      snowNote.textContent = text.note;

      state = paymentState(s, o.group);
      today.textContent = todayText(state);
      why.textContent = state.reason ?? MORNING;
      refresh();

      const view = gladeView(s, o.group);
      const feed = snowFeed(s, view.week);
      if (view.week !== prevWeek) prev = null;
      const events = view.phase === 'running' ? snowEvents(prev, feed, view.week) : [];
      prev = feed;
      prevWeek = view.week;
      mini.update(view, events);
    },
  };
}
