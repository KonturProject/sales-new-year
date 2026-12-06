import { h } from '@/admin/dom';
import { serverToday, type Snapshot } from '@/data/api';
import type { Facts } from '@/data/facts';
import type { Currency } from '@/engine/catalog';
import { formatRub, parseRub, RUB_HINT } from '@/engine/format';
import { finalKey, pendingFinal, readClosed, snowEvents, type CandyEvent, type SnowFeed, type SnowWeekN } from '@/engine/snow';
import type { GroupCode } from '@/engine/types';
import type { GladeGame } from '@/snow/glade/game';
import { firstToday } from '@/snow/lines/memory';
import { createMiniGlade } from '@/snow/mini';
import { seenFinals } from '@/snow/seen';
import { soundButton } from '@/snow/sound/button';
import { createSoundEngine } from '@/snow/sound/engine';
import { readSound } from '@/snow/sound/pref';
import { MUSIC_CREDITS } from '@/snow/sound/tracks';
import { finalView, gladeView, snowFeed, type GladeView } from '@/snow/view';
import { paymentState, PAY_MAX_KOP, payKop, snowCard, snowCardText, todayText, treeCard, type PaymentState } from './model';

/** Чем кончилась трата: записана, сервер отказал или связь оборвалась, РГ передумал или идёт другая трата. */
export type PayOutcome = 'ok' | 'failed' | 'cancelled';

const CURRENCY_TITLE: Record<Currency, string> = { coins: 'Монеты', flakes: 'Снежинки', keys: 'Ключики' };
const CURRENCIES: Currency[] = ['coins', 'flakes', 'keys'];
const MORNING = 'Утром файл оплат заменит эти числа официальными.';
const RANGE_HINT = `Сумма платёжки — от 0,01\u00a0₽ до ${formatRub(PAY_MAX_KOP)}`;
/** Сколько висит зов «Ваша Снегурочка пляшет» и сколько после него раскрытие ещё показывает свой крупный план. */
const CALL_MS = 10_000;
/** Раскрытая поляна видна меньше чем на треть — звук затихает, новый крупный план ждёт (спека части 4, раздел 5, п. 7). */
const IN_VIEW = 1 / 3;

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
    const before = ownEvents;
    try {
      if ((await o.pay(kop)) === 'ok') {
        input.value = '';
        if (expanded) {
          // свой танец не пропускают: страница едет к поляне; без целой конфеты — Снегурочка просто радуется
          const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
          wrap.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
          if (ownEvents === before) game?.cheer(o.group);
        }
      }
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
  const mini = createMiniGlade({ onExpand: () => expand() });
  mini.setActive(true);
  const stage = h('section', { class: 'snow-stage', 'data-snow-stage': '' }, mini.el);

  // «⤢ Развернуть»: панели в ряд наверху, под ними поляна на Phaser; чанк — только по первому раскрытию
  const gladeTitle = h('h2', { class: 'glade-title' });
  const collapseBtn = h('button', { type: 'button', class: 'glade-collapse', 'data-glade-collapse': '', onclick: () => collapse() }, 'Свернуть ✕');
  // звук: один движок на блок, AudioContext — только после нажатия «Звук» (спека части 4, раздел 8)
  const sound = createSoundEngine('', readSound({ getItem: (k) => localStorage.getItem(k) }));
  const soundBtn = soundButton(sound, { setItem: (k, v) => localStorage.setItem(k, v) });
  const box = h('div', { class: 'glade-box', 'data-snow-glade': '' });
  const wrap = h('section', { class: 'glade-wrap', hidden: true },
    h('div', { class: 'glade-head', 'data-glade-head': '' }, gladeTitle, h('div', { class: 'glade-tools' }, soundBtn, collapseBtn)),
    box,
    h('p', { class: 'music-credits glade-credits' }, MUSIC_CREDITS));
  let game: GladeGame | null = null;
  let loading = false;
  let expanded = false;
  let lastView: GladeView | null = null;
  let lastSnap: Snapshot | null = null;
  /** Финалы недель, которые этот браузер уже видел (замысел 4.3: каждый зритель — один раз). */
  const store: Pick<Storage, 'getItem' | 'setItem'> = { getItem: (k) => localStorage.getItem(k), setItem: (k, v) => localStorage.setItem(k, v) };
  const seen = seenFinals(store);
  let playing = false;
  /** Поляна на виду (не прокручена с глаз). */
  let inView = false;
  /** Сколько своих начислений пришло: платёжка без них — радость без камеры. */
  let ownEvents = 0;
  /** Своё начисление, пока поляна свёрнута или грузится: раскрытие в течение 10 с показывает его крупный план. */
  let pendingOwn: { event: CandyEvent; until: number } | null = null;
  let callTimer: ReturnType<typeof setTimeout> | null = null;

  function setCall(on: boolean): void {
    mini.setCall(on);
    if (callTimer !== null) clearTimeout(callTimer);
    callTimer = on ? setTimeout(() => {
      callTimer = null;
      mini.setCall(false);
    }, CALL_MS) : null;
  }

  /** События для первого кадра раскрытой поляны: своё начисление, если оно ещё свежее. */
  function takePending(): CandyEvent[] {
    const p = pendingOwn;
    pendingOwn = null;
    setCall(false);
    return p && Date.now() < p.until ? [p.event] : [];
  }

  /** Звук слышен, только когда поляна раскрыта, на виду и вкладка открыта; иначе затихает за 0,2 с. */
  function syncHush(): void {
    sound.hush(!(expanded && inView && document.visibilityState === 'visible'));
  }

  /** Неувиденный финал — сразу на раскрытой поляне; после него — следующий неувиденный, потом текущая неделя. */
  function playPending(): void {
    if (!game || !lastSnap || !expanded || playing) return;
    const closed = lastSnap.snow?.closed ?? {};
    const w = pendingFinal(closed, seen.keys());
    const c = w === null ? null : readClosed(closed, w);
    const f = w === null ? null : finalView(lastSnap, w, o.group);
    if (w === null || !c || !f) return;
    seen.add(finalKey(w, c));
    mini.setFinalBadge(false);
    playing = true;
    gladeTitle.textContent = f.header;
    game.playFinal(f, () => {
      playing = false;
      if (lastView) gladeTitle.textContent = lastView.header;
      playPending();
    });
  }

  /** Переключение вида без прыжка страницы: та же прокрутка, те же узлы формы. */
  /** Прокрутка до раскрытия: «Свернуть» возвращает на это место. */
  let scrollBefore = 0;

  /** Диалог Снегурочек — первый показ раскрытой поляны за день в этом браузере (спека части 4, раздел 9). */
  function greetToday(): void {
    if (game && expanded && lastSnap && firstToday(store, serverToday(lastSnap))) game.greet();
  }

  function expand(): void {
    if (expanded) return;
    expanded = true;
    scrollBefore = scrollY;
    el.classList.add('expanded');
    wrap.hidden = false;
    // поляна по высоте окна: встаём на неё целиком
    wrap.scrollIntoView({ block: 'start' });
    mini.setActive(false);
    collapseBtn.focus({ preventScroll: true });
    if (game) {
      game.wake();
      // неувиденный финал — первым; своё начисление встанет в очередь после него
      playPending();
      if (lastView) game.update(lastView, takePending());
      greetToday();
      syncHush();
      return;
    }
    syncHush();
    if (loading) return;
    loading = true;
    box.replaceChildren(h('p', { class: 'glade-note' }, 'Загружаем поляну…'));
    import('@/snow/glade/game')
      .then((m) => {
        box.replaceChildren();
        return m.createGladeGame(box, { sound });
      })
      .then((g) => {
        game = g;
        g.setInView(inView);
        // неувиденный финал — первым; своя платёжка, пока грузилась поляна, — крупным планом сразу или после финала
        if (expanded) playPending();
        if (lastView) g.update(lastView, expanded ? takePending() : []);
        greetToday();
        if (!expanded) g.sleep();
      })
      .catch(() => {
        box.replaceChildren(h('p', { class: 'glade-note' }, 'Поляну не удалось загрузить — обновите страницу'));
      })
      .finally(() => {
        loading = false;
      });
  }

  function collapse(): void {
    if (!expanded) return;
    expanded = false;
    el.classList.remove('expanded');
    wrap.hidden = true;
    scrollTo(scrollX, scrollBefore);
    game?.sleep();
    syncHush();
    mini.setActive(true);
    mini.el.querySelector<HTMLElement>('[data-glade-expand]')?.focus({ preventScroll: true });
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && expanded && !document.querySelector('dialog[open]')) collapse();
  });
  document.addEventListener('visibilitychange', syncHush);
  // поляна прокручена с глаз (например, к лавке): новый крупный план ждёт, звук затихает
  if (typeof IntersectionObserver !== 'undefined') {
    new IntersectionObserver(([e]) => {
      inView = !!e && e.isIntersecting && e.intersectionRatio >= IN_VIEW - 0.01;
      game?.setInView(inView);
      syncHush();
    }, { threshold: [0, IN_VIEW, 0.5, 1] }).observe(wrap);
  } else inView = true;
  syncHush();
  /** Прошлый вход событий поляны; при смене недели — заново, без «фантомного» падения. */
  let prev: SnowFeed | null = null;
  let prevWeek: SnowWeekN | null = null;

  const el = h('section', { class: 'snow-block', 'data-snow-block': '' },
    h('div', { class: 'snow-left' }, treeEl, snowEl, form),
    stage,
    wrap);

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
      const own = events.find((e) => e.group === o.group);
      if (own) {
        ownEvents++;
        // свёрнуто — зов на миниатюре; раскрыто, но поляна ещё грузится — покажем после загрузки
        if (!expanded || !game) pendingOwn = { event: own, until: Date.now() + CALL_MS };
        if (!expanded) setCall(true);
      }
      lastView = view;
      lastSnap = s;
      if (!playing) gladeTitle.textContent = view.header;
      mini.update(view, expanded ? [] : events);
      mini.setFinalBadge(!playing && pendingFinal(s.snow?.closed ?? {}, seen.keys()) !== null);
      if (game && expanded) {
        game.update(view, events);
        playPending();
        greetToday();
      }
    },
  };
}
