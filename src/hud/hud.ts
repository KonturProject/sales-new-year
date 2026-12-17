import type { DateStr } from '@/engine/types';
import { createCeremonyHud, type CeremonyHud } from './ceremony';
import { createHonor } from './honor';
import { createRoomOverlay } from './room';
import { createShopPanel } from './shop';
import { createScroll } from './scroll';
import { signLines, type ScreenKind } from './state';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = '') => {
  const e = document.createElement(tag);
  e.className = cls;
  if (text) e.textContent = text;
  return e;
};

/** Что говорит экран в каждом состоянии (спека 6.4); `null` — площадь без надписи. */
const STATE_TEXT: Record<ScreenKind, { title: string; sub: string } | null> = {
  loading: { title: 'Площадь просыпается…', sub: '' },
  unset: { title: 'Игра ещё не запущена', sub: 'площадь откроется, когда подключат сервер' },
  key: { title: 'Нужна ссылка с ключом', sub: 'Откройте ссылку экрана из админки (вкладка «Экран»)' },
  before: { title: 'Лавка открывается 1 декабря', sub: 'в 10:00 зажгутся фонари' },
  game: null,
  rest: { title: 'Площадь отдыхает', sub: 'выходной: Гринч спит, лавка ждёт понедельника' },
  finale: null,
  after: { title: 'С Новым годом!', sub: 'спасибо за декабрь' },
};

export interface Hud {
  sign(today: DateStr, tiers: readonly number[]): void;
  fresh(text: string): void;
  state(kind: ScreenKind, offline: boolean): void;
  scroll: ReturnType<typeof createScroll>;
  /** свиток облёта ёлки: кому посвящена игрушка и записка РГ */
  honor: ReturnType<typeof createHonor>;
  /** комната домика поверх площади (волна 2б) */
  room: ReturnType<typeof createRoomOverlay>;
  /** «Сегодня в лавке» — часовой показ */
  shop: ReturnType<typeof createShopPanel>;
  /** надписи церемонии финала */
  ceremony: CeremonyHud;
}

/** Слой поверх площади: вывеска с ярусами, строка свежести, надпись состояния, пометка «нет связи». */
export function createHud(root: HTMLElement): Hud {
  const sign = el('div', 'sign');
  const title = el('div', 'sign-title');
  const sub = el('div', 'sign-sub');
  const tiers = el('div', 'tiers');
  const bars = Array.from({ length: 5 }, () => {
    const t = el('div', 'tier');
    const fill = el('i', '');
    t.append(fill);
    tiers.append(t);
    return fill;
  });
  sign.append(title, sub, tiers);
  const fresh = el('div', 'fresh');
  const banner = el('div', 'state');
  const bannerTitle = el('div', 'state-title');
  const bannerSub = el('div', 'state-sub');
  banner.append(bannerTitle, bannerSub);
  banner.hidden = true;
  const offline = el('div', 'offline', 'нет связи · площадь на последних данных');
  offline.hidden = true;
  root.append(sign, fresh, banner, offline);
  const scroll = createScroll(root);
  const honor = createHonor(root);
  const room = createRoomOverlay(root);
  const shop = createShopPanel(root);
  const ceremony = createCeremonyHud(root);

  return {
    scroll,
    honor,
    room,
    shop,
    ceremony,
    sign(today, fill) {
      const s = signLines(today);
      title.textContent = s.title;
      sub.replaceChildren(s.sub[0], ...(s.sub[1] ? [Object.assign(document.createElement('b'), { textContent: s.sub[1] }), s.sub[2]] : []));
      bars.forEach((b, i) => { b.style.width = `${Math.round(100 * Math.min(1, fill[i] ?? 0))}%`; });
    },
    fresh(text) { fresh.textContent = text; },
    state(kind, isOffline) {
      const t = STATE_TEXT[kind];
      banner.hidden = !t;
      banner.dataset.kind = kind;
      if (t) { bannerTitle.textContent = t.title; bannerSub.textContent = t.sub; }
      sign.hidden = kind === 'key' || kind === 'loading' || kind === 'unset';
      offline.hidden = !isOffline;
    },
  };
}
