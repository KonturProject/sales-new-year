import { h } from '@/admin/dom';
import type { CandyEvent } from '@/engine/snow';
import { GROUPS, type GroupCode } from '@/engine/types';
import { SACK_CELL, SNOW_ART, SNOW_CELL, SNOW_POSE } from './art';
import { flakeStep } from './flakes';
import { figureHeight, figureWidth, GLADE_SPOTS, sackBottom, sackOffset, sackSize, spotScale } from './layout';
import type { GladeView } from './view';
import './mini.css';

/** Сколько тактов бежит число после платёжки и сколько висит «+N». */
const RUN_TICKS = 4;
const PLUS_TICKS = 3;
const FLAKES = 14;

interface Slot {
  el: HTMLElement;
  fig: HTMLElement;
  sack: HTMLElement;
  num: HTMLElement;
  plus: HTMLElement;
  plate: HTMLElement;
  sad: HTMLElement;
  oval: HTMLElement;
  /** Свой сдвиг фазы моргания: кадр покоя раз в `period` тактов. */
  period: number;
  offset: number;
  shown: number | null;
  run: { from: number; to: number; step: number } | null;
  plusLeft: number;
}

/** Кадр листа маскота 4×2 через background-position. */
function pose(el: HTMLElement, frame: number): void {
  const col = frame % 4;
  const row = Math.floor(frame / 4);
  el.style.backgroundPosition = `${(col / 3) * 100}% ${row * 100}%`;
}

const cq = (n: number) => `${n.toFixed(3)}cqw`;
const numText = (n: number | null) => (n === null ? '—' : String(n));

/**
 * Миниатюра поляны в кабинете РГ: шестеро в кругу, мешки с числами, такт раз в секунду, никакой физики.
 * DOM строится один раз; скрытая вкладка или свёрнутое окно — такт стоит.
 */
export function createMiniGlade(o: { onExpand(): void }): {
  el: HTMLElement;
  update(v: GladeView, events: CandyEvent[]): void;
  setActive(on: boolean): void;
  /** Неделю подвели, а этот браузер финал ещё не видел: значок зовёт развернуть поляну. */
  setFinalBadge(on: boolean): void;
  /** Своя платёжка в свёрнутом виде: 10 с зовём посмотреть свой танец (спека части 4, раздел 2). */
  setCall(on: boolean): void;
} {
  const title = h('p', { class: 'mini-title', 'data-glade-title': '' });
  const expand = h('button', { type: 'button', class: 'mini-expand', 'data-glade-expand': '', onclick: () => o.onExpand() }, '⤢ Развернуть');
  const flakes = Array.from({ length: FLAKES }, (_, i) => {
    const f = h('i', { class: 'flake' });
    f.style.left = `${(i * 37 + 11) % 100}%`;
    f.style.top = `${(i * 53 + 7) % 100}%`;
    return f;
  });
  const badge = h('button', { type: 'button', class: 'mini-final', 'data-final-badge': '', hidden: true, onclick: () => o.onExpand() }, 'Итоги недели! ⤢');
  const call = h('button', { type: 'button', class: 'mini-call', 'data-glade-call': '', hidden: true, onclick: () => o.onExpand() }, 'Ваша Снегурочка пляшет — ⤢ посмотреть');
  const el = h('div', { class: 'glade-mini', 'data-glade-mini': '', 'data-ticks': '0' }, ...flakes, title, expand, badge, call);
  el.style.backgroundImage = `url(${SNOW_ART.gladeSmall})`;

  const slots = {} as Record<GroupCode, Slot>;
  GROUPS.forEach((g, i) => {
    const spot = GLADE_SPOTS[g];
    const cellH = figureHeight(spot.y, true) * SNOW_CELL.h / SNOW_CELL.tall;
    const cellW = cellH * SNOW_CELL.w / SNOW_CELL.h;
    const fig = h('div', { class: 'fig' });
    fig.style.cssText = `width:${cq(cellW)};height:${cq(cellH)};left:${cq(-cellW / 2)};bottom:${cq(-cellH * (SNOW_CELL.h - SNOW_CELL.foot) / SNOW_CELL.h)};` +
      `background-image:url(${SNOW_ART.mascots[g]})${spot.right ? ';transform:scaleX(-1)' : ''}`;
    pose(fig, SNOW_POSE.stand);
    const num = h('span', { class: 'num' });
    const plus = h('span', { class: 'plus', hidden: true });
    // «Пусто, грустно» — под самим мешком и наружу, от фигурки: пустой мешок узкий, надпись шире
    const sad = h('div', { class: `sad ${spot.right ? 'out-right' : 'out-left'}`, hidden: true }, 'Пусто, грустно');
    const sack = h('div', { class: 'sack' }, num, plus, sad);
    sack.style.backgroundImage = `url(${SNOW_ART.sack})`;
    sack.style.fontSize = cq(3 * spotScale(spot.y));
    const oval = h('div', { class: 'oval', hidden: true });
    oval.style.width = cq(figureWidth(spot.y, true) * 1.5);
    const plate = h('div', { class: 'plate' }, g);
    const slotEl = h('div', { class: 'gslot', 'data-glade-group': g }, oval, sack, fig, h('div', { class: 'under' }, plate));
    slotEl.style.cssText = `left:${spot.x}%;top:${spot.y}%;z-index:${Math.round(spot.y)}`;
    el.append(slotEl);
    slots[g] = { el: slotEl, fig, sack, num, plus, plate, sad, oval, period: 3 + (i % 3), offset: (i * 2) % 5, shown: null, run: null, plusLeft: 0 };
  });

  /** Мешок по числу конфет: размер (CSS-переход 1 с), кадр и место за спиной. */
  function placeSack(g: GroupCode, candies: number | null, stage: number): void {
    const spot = GLADE_SPOTS[g];
    const s = slots[g];
    const { w } = sackSize(candies, spot.y, true);
    const box = w * SACK_CELL.h / SACK_CELL.w;
    const half = figureWidth(spot.y, true) / 2;
    s.sack.style.width = cq(w);
    s.sack.style.height = cq(box);
    s.sack.style.bottom = cq(sackBottom(spot.y));
    s.sack.style.left = cq(spot.right ? half + sackOffset(w) + w * 0.48 : -half + sackOffset(w));
    s.sack.style.backgroundPosition = `${(stage / 5) * 100}% 0`;
  }

  let ticks = 0;
  let active = false;
  let timer: ReturnType<typeof setInterval> | null = null;

  function tick(): void {
    if (!active || document.visibilityState !== 'visible') return;
    ticks++;
    el.dataset.ticks = String(ticks);
    flakes.forEach((f, i) => {
      const step = flakeStep(parseFloat(f.style.top), i);
      f.style.transition = step.wrap ? 'none' : '';
      f.style.top = `${step.top}%`;
    });
    for (const g of GROUPS) {
      const s = slots[g];
      pose(s.fig, (ticks + s.offset) % s.period === 0 ? SNOW_POSE.idle : SNOW_POSE.stand);
      if (s.run) {
        s.run.step++;
        const v = s.run.step >= RUN_TICKS ? s.run.to : s.run.from + Math.round((s.run.to - s.run.from) * s.run.step / RUN_TICKS);
        s.num.textContent = String(v);
        if (s.run.step >= RUN_TICKS) s.run = null;
      }
      if (s.plusLeft > 0 && --s.plusLeft === 0) s.plus.hidden = true;
    }
  }

  function sync(): void {
    const want = active && document.visibilityState === 'visible';
    if (want && timer === null) timer = setInterval(tick, 1000);
    if (!want && timer !== null) {
      clearInterval(timer);
      timer = null;
    }
  }
  document.addEventListener('visibilitychange', sync);

  return {
    el,
    update(v, events) {
      title.textContent = v.header;
      const byGroup = new Map(events.map((e) => [e.group, e]));
      for (const gv of v.groups) {
        const s = slots[gv.group];
        s.plate.classList.toggle('own', gv.own);
        s.oval.hidden = !gv.own;
        s.sad.hidden = gv.candies !== 0;
        placeSack(gv.group, gv.candies, gv.stage);
        const e = byGroup.get(gv.group);
        if (e) {
          s.run = { from: e.from, to: gv.candies ?? e.to, step: 0 };
          s.num.textContent = String(e.from);
          s.plus.textContent = `+${(gv.candies ?? e.to) - e.from}`;
          s.plus.hidden = false;
          s.plusLeft = PLUS_TICKS;
        } else if (!s.run || s.run.to !== gv.candies) {
          s.run = null;
          s.num.textContent = numText(gv.candies);
        }
        // конфет стало меньше (платёжку сняли) — «+N» той платёжки больше не к месту
        if (!e && (gv.candies ?? 0) < (s.shown ?? 0)) {
          s.plus.hidden = true;
          s.plusLeft = 0;
        }
        s.shown = gv.candies;
      }
    },
    setActive(on) {
      active = on;
      sync();
    },
    setFinalBadge(on) {
      badge.hidden = !on;
    },
    setCall(on) {
      call.hidden = !on;
    },
  };
}
