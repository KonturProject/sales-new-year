import { serverToday, type Snapshot } from '@/data/api';
import type { Facts } from '@/data/facts';
import { isWorkingDay } from '@/engine/calendar';
import { CATALOG, itemByCode, tierOfSlot, type Tier } from '@/engine/catalog';
import { toyOfDayState } from '@/engine/toyOfDay';
import { iconPath } from '@/square/art';

export interface ShopLines {
  tier: Tier | null;
  toys: { art: string; name: string; price: number }[];
  day: { art: string; name: string } | null;
}

/**
 * «Сегодня в лавке» для часового показа: общие игрушки открытого яруса с ценами и игрушка дня, пока она в продаже.
 * `hide` — покупки, чья сцена ещё в очереди: игрушка дня, купленная во время показа, до своей сцены ещё на витрине.
 */
export function shopLines(s: Snapshot, f: Facts, hide: ReadonlySet<number> = new Set()): ShopLines {
  const tier = f.tree.free.length ? tierOfSlot(Math.min(...f.tree.free)) : null;
  const toys = tier === null ? [] : CATALOG.filter((i) => i.tier === tier && i.kind === 'common').map((i) => ({ art: i.art, name: i.name, price: i.price }));
  const date = serverToday(s);
  const st = toyOfDayState({ purchases: s.purchases.filter((p) => !hide.has(p.id)), date, time: s.serverNow.slice(11, 16), working: isWorkingDay(date, f.rank.cfg), overrides: s.toyOfDay ?? {} });
  const item = st.status === 'open' ? itemByCode(st.item) : undefined;
  return { tier, toys, day: item ? { art: item.art, name: item.name } : null };
}

const div = (cls: string, text = '') => Object.assign(document.createElement('div'), { className: cls, textContent: text });
const done = (a: Animation) => a.finished.then(() => undefined, () => undefined);
const coins = (n: number) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? 'монета' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'монеты' : 'монет'}`;

/** Панель «Сегодня в лавке» поверх площади на минуту часового показа. */
export function createShopPanel(root: HTMLElement): { show(l: ShopLines, ms: number): Promise<void>; readonly open: boolean } {
  const panel = div('shop-panel');
  panel.hidden = true;
  root.append(panel);
  let open = false;
  return {
    get open() { return open; },
    async show(l, ms) {
      const toy = (t: { art: string; name: string }, extra: string) => {
        const e = div('shop-toy');
        e.append(Object.assign(document.createElement('img'), { src: iconPath(t.art), alt: '' }), div('shop-name', t.name), div('shop-price', extra));
        return e;
      };
      panel.replaceChildren(
        div('shop-title', 'Сегодня в лавке'),
        div('shop-sub', l.tier === null ? 'Ярусы наряжены — подарки под ёлку' : `${l.tier}-й ярус`),
        Object.assign(div('shop-row'), {}),
      );
      const row = panel.lastElementChild!;
      for (const t of l.toys) row.append(toy(t, coins(t.price)));
      if (l.day) {
        const d = toy(l.day, 'игрушка дня · до 18:00');
        d.classList.add('day');
        row.append(d);
      }
      panel.append(div('shop-note', 'И у каждой группы — своя игрушка серии'));
      open = true;
      panel.hidden = false;
      await done(panel.animate([{ opacity: 0, transform: 'translate(-50%, 30px)' }, { opacity: 1, transform: 'translate(-50%, 0)' }], { duration: 500, fill: 'forwards' }));
      await new Promise((r) => setTimeout(r, ms));
      await done(panel.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 400, fill: 'forwards' }));
      for (const a of panel.getAnimations()) a.cancel();
      panel.hidden = true;
      panel.replaceChildren();
      open = false;
    },
  };
}
