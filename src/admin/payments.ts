import { THEME } from './theme';
import { serverToday, type Snapshot } from '@/data/api';
import { formatRub, parseRub, rubInput, RUB_HINT } from '@/engine/format';
import { GROUPS, type DateStr, type GroupCode } from '@/engine/types';
import type { AdminCtx } from './ctx';
import { errorText, h, ruDate } from './dom';

/** Запись журнала внесений из `getPrivate`: кто и когда сдвинул предварительное число группы. */
export interface PaymentLogEntry {
  id: number;
  /** время сервера, `2026-12-10T09:05:12+03:00` */
  at: string;
  date: DateStr;
  group: GroupCode;
  delta: number;
  /** `rg` — платёжка РГ, `admin` — координатор в админке */
  source: string;
  /** разница рублей дня в копейках (со знаком); у записей до «Снегурочек» нет или 0 */
  amount?: number;
}

const SOURCE_TITLE: Record<string, string> = { rg: 'РГ', admin: 'координатор' };

const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');

/** Журнал за день, новые сверху: «09:05 · СР2 · +1 · 12 500 ₽ · РГ»; сумма — разница рублей дня, без суммы — не пишется. */
export function paymentLogLines(log: PaymentLogEntry[], date: DateStr): string[] {
  return log
    .filter((e) => e.date === date)
    .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : b.id - a.id))
    .map((e) => [e.at.slice(11, 16), e.group, signed(e.delta), e.amount ? formatRub(e.amount) : null, SOURCE_TITLE[e.source] ?? 'другое']
      .filter((x) => x !== null).join(' · '));
}

/** Верхние границы `setProvisional` на сервере (`MAX_COUNT`, `MAX_KOP` в Code.gs). */
const MAX_COUNT = 10_000;
const MAX_KOP = 100_000_000_000;

export interface DayEntry {
  count: number;
  /** рубли дня в копейках */
  kop: number;
}

/** Предварительные числа оплат и их рубли на «сегодня» по часам сервера; где ничего не внесено — 0. */
export function provisionalToday(s: Snapshot): Record<GroupCode, DayEntry> {
  const today = serverToday(s);
  const out = Object.fromEntries(GROUPS.map((g) => [g, { count: 0, kop: 0 }])) as Record<GroupCode, DayEntry>;
  for (const p of s.provisional) if (p.date === today) out[p.group].count = p.count;
  for (const m of s.money ?? []) if (m.date === today) out[m.group].kop = m.kop;
  return out;
}

/** Рубли из поля: пусто — 0, иначе только целой строкой (решение владельца 04.12); `null` — непонятно. */
export const dayKop = (rub: string): number | null => (rub.trim() === '' ? 0 : parseRub(rub));

/**
 * Из введённых строк — только изменённые группы: число целое 0..10000, рубли целой строкой (пусто = 0 ₽),
 * при 0 оплат — 0 ₽. Первое неверное значение останавливает всё.
 */
export function provisionalChanges(
  current: Record<GroupCode, DayEntry>,
  entered: Record<GroupCode, { count: string; rub: string }>,
): { changes: ({ group: GroupCode } & DayEntry)[] } | { error: string } {
  const changes: ({ group: GroupCode } & DayEntry)[] = [];
  for (const group of GROUPS) {
    const text = entered[group].count.trim();
    if (!/^\d+$/.test(text) || Number(text) > MAX_COUNT) return { error: `${group}: введите целое число от 0 до ${MAX_COUNT}` };
    const count = Number(text);
    const kop = dayKop(entered[group].rub);
    if (kop === null) return { error: `${group}: ${RUB_HINT}` };
    if (kop > MAX_KOP) return { error: `${group}: сумма за день не больше ${formatRub(MAX_KOP)}` };
    if (count === 0 && kop > 0) return { error: `${group}: при 0 оплат сумма должна быть 0 ₽` };
    if (count !== current[group].count || kop !== current[group].kop) changes.push({ group, count, kop });
  }
  return { changes };
}

/** Вкладка «Оплаты»: числа оплат групп за сегодня (предварительные, до загрузки отчёта). */
export async function paymentsTab(ctx: AdminCtx): Promise<HTMLElement> {
  const snapshot = await ctx.snapshot();
  let today = serverToday(snapshot);
  let current = provisionalToday(snapshot);
  const status = h('p', { role: 'status' });
  /** итог записи; ошибка и смена дня — красным */
  const say = (text: string, bad = false) => {
    status.textContent = text;
    status.classList.toggle('bad', bad);
  };
  const day = h('time', { 'data-today': today, datetime: today }, ruDate(today));
  const inputs = Object.fromEntries(
    GROUPS.map((g) => [g, h('input', {
      type: 'number', min: 0, max: MAX_COUNT, step: 1, value: current[g].count, 'data-pay': g, required: true,
      inputmode: 'numeric', 'aria-label': `${g}: оплат сегодня`, oninput: () => mark(),
    })]),
  ) as Record<GroupCode, HTMLInputElement>;
  const rubs = Object.fromEntries(
    GROUPS.map((g) => [g, h('input', {
      type: 'text', value: rubInput(current[g].kop), 'data-pay-rub': g, inputmode: 'decimal', autocomplete: 'off',
      'aria-label': `${g}: рублей за сегодня`, oninput: () => mark(),
    })]),
  ) as Record<GroupCode, HTMLInputElement>;
  const hints = Object.fromEntries(GROUPS.map((g) => [g, h('small', { class: 'pay-hint', 'data-pay-hint': g, hidden: true }, RUB_HINT)])) as Record<GroupCode, HTMLElement>;
  /** несохранённые числа и рубли подсвечены; непонятные рубли — красным, с подсказкой */
  const mark = () => {
    for (const g of GROUPS) {
      const kop = dayKop(rubs[g].value);
      const changed = inputs[g].value.trim() !== String(current[g].count) || kop !== current[g].kop;
      inputs[g].closest('.pay-card')?.classList.toggle('changed', changed);
      rubs[g].classList.toggle('bad', kop === null);
      rubs[g].setAttribute('aria-invalid', String(kop === null));
      hints[g].hidden = kop !== null;
    }
  };
  const fill = () => {
    for (const g of GROUPS) {
      inputs[g].value = String(current[g].count);
      rubs[g].value = rubInput(current[g].kop);
    }
  };
  const step = (g: GroupCode, delta: number) => () => {
    inputs[g].value = String(Math.max(0, (Number(inputs[g].value) || 0) + delta));
    mark();
  };
  const card = (g: GroupCode) => h(
    'div',
    { class: 'pay-card', style: `--group: ${THEME[g].accent}` },
    h('div', { class: 'pay-head' }, h('b', {}, g), h('span', { class: 'muted' }, THEME[g].species)),
    h(
      'div',
      { class: 'pay-row' },
      h('button', { type: 'button', class: 'step', 'aria-label': `${g}: на одну меньше`, onclick: step(g, -1) }, '−'),
      inputs[g],
      h('button', { type: 'button', class: 'step', 'aria-label': `${g}: на одну больше`, onclick: step(g, 1) }, '+'),
    ),
    h('label', { class: 'pay-rub' }, h('span', { class: 'muted' }, '₽ за день'), rubs[g]),
    hints[g],
  );

  // журнал внесений за сегодня: кто (РГ или координатор) и когда сдвинул число группы
  const journalList = h('ul', { class: 'pay-log', 'data-pay-log': true });
  const journal = h('details', { class: 'pay-journal' }, h('summary', {}, 'Журнал внесений за сегодня'), journalList);
  const paintJournal = async () => {
    try {
      const { paymentLog } = await ctx.session.call<{ paymentLog: PaymentLogEntry[] }>('getPrivate');
      const lines = paymentLogLines(paymentLog, today);
      journalList.replaceChildren(...(lines.length ? lines.map((l) => h('li', {}, l)) : [h('li', { class: 'muted' }, 'Сегодня ещё никто не вносил.')]));
    } catch (e) {
      journalList.replaceChildren(h('li', { class: 'bad' }, errorText(e)));
    }
  };
  journal.addEventListener('toggle', () => {
    if (journal.open) void paintJournal();
  });

  const form = h(
    'form',
    {
      class: 'pay-form',
      onsubmit: (e) => {
        e.preventDefault();
        void save();
      },
    },
    h('h2', {}, 'Оплаты за сегодня, ', day),
    h('p', { class: 'muted' }, 'Сколько оплат у группы за сегодня — нарастающим итогом. РГ вносят свои платёжки сами, здесь их видно и можно поправить. Площадь на экране сразу пересчитает процент плана и монеты; утром файл оплат заменит эти числа точными. Рубли — сумма платёжек дня; утром файл заменит и их. Сумму вносите целой строкой, без пробелов: 12500 или 12500,50.'),
    h('div', { class: 'pay-grid' }, ...GROUPS.map(card)),
    h('button', { type: 'submit' }, 'Сохранить'),
    status,
    journal,
  );

  async function save(): Promise<void> {
    const entered = Object.fromEntries(GROUPS.map((g) => [g, { count: inputs[g].value, rub: rubs[g].value }])) as Record<GroupCode, { count: string; rub: string }>;
    const result = provisionalChanges(current, entered);
    if ('error' in result) {
      say(result.error, true);
      return;
    }
    // вкладку могли открыть вчера: числа пишутся только в сегодняшний день сервера.
    // День сверяется и без правок: те же числа, что со вчера, — это ещё не внесённый новый день
    let fresh: Snapshot;
    try {
      fresh = await ctx.snapshot();
    } catch (e) {
      say(errorText(e), true);
      return;
    }
    if (serverToday(fresh) !== today) {
      today = serverToday(fresh);
      current = provisionalToday(fresh);
      fill();
      day.dateTime = today;
      day.dataset.today = today;
      day.textContent = ruDate(today);
      mark();
      say(`Наступило ${ruDate(today)}: в полях числа нового дня. Проверьте и сохраните ещё раз.`, true);
      return;
    }
    if (!result.changes.length) {
      say('Изменений нет');
      return;
    }
    const saved: GroupCode[] = [];
    try {
      for (const c of result.changes) {
        await ctx.session.call('setProvisional', { date: today, group: c.group, count: c.count, amount: c.kop });
        current[c.group] = { count: c.count, kop: c.kop };
        saved.push(c.group);
      }
      say(`Сохранено в ${new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}: ${saved.join(', ')}`);
      if (journal.open) void paintJournal();
    } catch (e) {
      say(`${errorText(e)}${saved.length ? `. Уже сохранено: ${saved.join(', ')}` : ''}`, true);
    }
    mark();
  }

  return form;
}
