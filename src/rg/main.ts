import '@fontsource-variable/nunito';
import '@fontsource/marmelad';
import './rg.css';
import { h, newVersionSlot } from '@/admin/dom';
import { api, resolvePollMs, screenKey, type Snapshot } from '@/data/api';
import { buildFacts, type Facts } from '@/data/facts';
import { createStore } from '@/data/store';
import { CATALOG, CURRENCY_OF, tierOfSlot, type CatalogItem, type Currency } from '@/engine/catalog';
import { GROUPS, type GroupCode } from '@/engine/types';
import { ART, iconPath } from '@/square/art';
import { treeGeometry } from '@/room/treeGeometry';
import { amount, anywhereTarget, askAccepted, buyBody, noteError, buyError, confirmText, dayCard, employeesOf, giftCards, paymentState, rareCard, roomPlaces, treeCards, type Card } from './model';
import { colorOf, COLORS, PALETTE_OF, PALETTES, type RoomPlace } from '@/engine/catalog';
import { renderRoom } from '@/room/render';
import { roomViewFor } from '@/room/view';
import { createSpender } from './spend';

const NAMES: Record<GroupCode, string> = { СР1: 'Лев', СР2: 'Скрудж', СР3: 'Гринч', СР5: 'Йода', СР6: 'Знайка', СР9: 'Смурфетта' };
const CATALOG_BY_CODE = new Map(CATALOG.map((i) => [i.code, i]));
const CURRENCY_TITLE: Record<Currency, string> = { coins: 'Монеты', flakes: 'Снежинки', keys: 'Ключики' };

const root = document.getElementById('app')!;
const updateSlot = newVersionSlot();
const store = createStore({
  fetchSnapshot: (since) => api.get(since),
  pollMs: resolvePollMs(location.search, { dev: import.meta.env.DEV, hostname: location.hostname }),
});

function showLogin(message = ''): void {
  const group = h('select', { 'aria-label': 'Группа' }, ...GROUPS.map((g) => h('option', { value: g }, `${g} · ${NAMES[g]}`)));
  // поле PIN без name: браузер не предлагает его сохранить; PIN живёт только в памяти страницы
  const input = h('input', { type: 'password', inputmode: 'numeric', autocomplete: 'off', required: true, 'aria-label': 'PIN' });
  const alert = h('p', { role: 'alert' }, message);
  const form = h('form', {
    class: 'login',
    onsubmit: (e) => {
      e.preventDefault();
      const groupPin = input.value;
      input.value = '';
      alert.textContent = '';
      const code = group.value as GroupCode;
      api.post<{ screenKey: string }>('groupLogin', { group: code, groupPin }).then((r) => {
        screenKey.set(r.screenKey);
        showWork(code, groupPin);
      }, (err) => { alert.textContent = buyError(err).replace('PIN сменился. Войдите заново', 'Неверный PIN'); });
    },
  },
  h('img', { src: ART.tree, alt: '', class: 'login-tree' }),
  h('h1', {}, 'Новогодняя площадь'),
  h('p', { class: 'muted' }, 'Страница руководителя группы'),
  h('label', {}, 'Группа', group),
  h('label', {}, 'PIN', input),
  h('button', { type: 'submit', class: 'primary' }, 'Войти'),
  alert);
  root.replaceChildren(updateSlot, form);
  input.focus();
}

/** Окно вопроса без системных диалогов; ответ раньше 500 мс не засчитывается. */
function ask(text: string): Promise<boolean> {
  return new Promise((resolve) => {
    const shownAt = performance.now();
    const close = (yes: boolean) => { dialog.close(); dialog.remove(); resolve(yes); };
    const dialog = h('dialog', { class: 'ask' },
      h('p', {}, text),
      h('div', { class: 'row' },
        h('button', { type: 'button', class: 'primary', onclick: () => { if (askAccepted(shownAt, performance.now())) close(true); } }, 'Да'),
        h('button', { type: 'button', onclick: () => close(false) }, 'Отмена')));
    dialog.addEventListener('cancel', (e) => { e.preventDefault(); close(false); });
    document.body.append(dialog);
    dialog.showModal();
  });
}

function showWork(group: GroupCode, groupPin: string): void {
  let slot: number | null = null;
  let employee = '';
  let note = '';
  /** записка к именной игрушке (волна 2а): видна на ТВ при облёте ёлки */
  let memo = '';
  let memoEl: HTMLInputElement | null = null;
  /** комната (волна 2б): выбранное место и что на нём примеряется — номер вещи в списке места и цвет */
  let roomPlace: RoomPlace = 'wall';
  const trying = new Map<RoomPlace, { index: number; color: number }>();
  const spender = createSpender<string>({
    send: (key, ref) => {
      const { action, body } = buyBody(key, { group, groupPin, employee, memo }, ref);
      return api.post(action, body);
    },
  });

  const status = h('p', { class: 'status', role: 'status' });
  const body = h('div', { class: 'work' });
  root.replaceChildren(updateSlot,
    h('header', { class: 'bar' },
      h('img', { src: iconPath(`mascot-sr${group.slice(2)}`), alt: '' }),
      h('h1', {}, `${group} · ${NAMES[group]}`),
      h('button', { type: 'button', onclick: () => { store.stop(); showLogin(); } }, 'Выйти')),
    status, body);

  async function run(key: string, question: string | null): Promise<void> {
    if (spender.busy) return;
    // записку проверяем до вопроса: сервер откажет такой без объяснений
    const bad = key.startsWith('tree:') && employee ? noteError(memo) : null;
    if (bad) {
      note = bad;
      status.textContent = bad;
      return;
    }
    if (question && !(await ask(question))) return;
    note = '';
    try {
      await spender.spend(key);
      if (key.startsWith('tree:')) { slot = null; memo = ''; }
    } catch (e) {
      note = buyError(e);
    }
    await store.refresh();
    const s = store.current();
    if (s) render(s);
  }

  const icon = (item: CatalogItem) => h('img', { src: iconPath(item.art), alt: '', loading: 'lazy' });
  const price = (item: CatalogItem) => amount(item.price, CURRENCY_OF[item.shop]);
  function cardEl(c: Card, onBuy: () => void, disabled = false): HTMLElement {
    const owned = c.item.kind === 'rare' ? 'Уже есть' : 'Уже стоит';
    const label = c.state === 'owned' ? owned : c.state === 'closed' ? 'Лавка закрыта' : c.state === 'poor' ? `Не хватает ${c.lack}` : 'Выбрать';
    const badge = c.item.kind === 'series' ? h('div', { class: 'badge' }, 'серия') : c.item.kind === 'rare' ? h('div', { class: 'badge rare' }, 'редкая') : null;
    return h('div', { class: `card ${c.state}${c.item.kind && c.item.kind !== 'common' ? ` ${c.item.kind}` : ''}` }, icon(c.item), badge,
      h('div', { class: 'name' }, c.item.name), h('div', { class: 'price' }, price(c.item)),
      h('button', { type: 'button', class: c.state === 'buy' ? 'primary' : '', disabled: c.state !== 'buy' || disabled || spender.busy, onclick: onBuy }, label));
  }

  function render(s: Snapshot): void {
    const f: Facts = buildFacts(s, s.serverNow.slice(0, 10));
    const view = f.groups[group];
    status.textContent = note;

    const wallet = h('section', { class: 'wallet' }, ...(['coins', 'flakes', 'keys'] as Currency[]).map((c) =>
      h('div', { class: `coin ${c}` }, h('b', {}, String(Math.max(0, view.balance[c]))), h('span', {}, CURRENCY_TITLE[c]))));

    const pay = paymentState(s, group);
    const payments = h('section', { class: 'panel' },
      h('h2', {}, 'Платёжки сегодня'),
      h('div', { class: 'pay' },
        h('b', { class: 'big' }, String(pay.today)),
        h('button', { type: 'button', class: 'primary', disabled: !pay.canAdd || spender.busy, onclick: () => void run('pay:1', null) }, 'Пришла платёжка'),
        h('button', { type: 'button', disabled: !pay.canRemove || spender.busy, onclick: () => void run('pay:-1', 'Убрать последнюю платёжку?') }, 'Убрать последнюю')),
      pay.reason ? h('p', { class: 'muted' }, pay.reason) : h('p', { class: 'muted' }, 'Утром файл оплат заменит эти числа официальными.'));

    const tree = treeCards(s, f, group);
    const day = dayCard(s, f, group);
    const rare = rareCard(s, f, group);
    // места: открытого яруса — для обычных игрушек; любые свободные — для игрушки дня и редкой (бледнее)
    if (slot !== null && !day.free.includes(slot)) slot = null;
    const onTier = slot !== null && tree.free.includes(slot);
    const people = employeesOf(s, group);
    const picker = h('div', { class: 'tree-pick' }, h('img', { src: ART.tree, alt: 'Ёлка' }));
    void treeGeometry().then((g) => {
      for (const n of day.free) {
        const p = g.slots[n - 1]!;
        picker.append(h('button', {
          type: 'button', class: `slot${tree.free.includes(n) ? '' : ' any'}${slot === n ? ' on' : ''}`, 'aria-label': `Место ${n}`,
          style: `left:${(100 * p.x) / g.w}%;top:${(100 * p.y) / g.h}%`,
          onclick: () => { slot = n; render(s); },
        }));
      }
    });
    const who = () => people.find((e) => e.id === employee);
    const whoName = () => { const w = who(); return w ? w.shortName || w.name : undefined; };
    // игрушка дня и редкая: любое свободное место; ёлка полная — без места, ляжет подарком под ёлку
    const target = anywhereTarget(day.free, slot);
    const full = day.free.length === 0;
    const buyAnywhere = (c: Card) => {
      if (target) void run(`tree:${c.item.code}:${target.slot}`, confirmText(c.item, { slot: target.slot, gift: target.gift, employee: whoName(), note: memo.trim() }));
    };
    const dayEl = h('div', { class: 'day' },
      h('h3', {}, 'Игрушка дня у Круэллы'),
      day.card
        ? h('div', { class: 'day-row' }, cardEl(day.card, () => buyAnywhere(day.card!), target === null),
          h('p', { class: 'muted' }, `Одна на весь филиал — достанется первой группе. До 18:00. ${full ? 'Ёлка полная — игрушка ляжет подарком под ёлку.' : target === null ? 'Выберите любое свободное место на ёлке.' : `Повесим на место ${target.slot}.`}`))
        : h('p', { class: 'muted' }, day.state.status === 'bought' ? `Сегодня её купила ${day.state.group}. Новая — завтра утром.`
          : day.state.status === 'gone' ? 'Игрушка дня ушла в 18:00 — новая завтра утром.' : 'Сегодня выходной — витрина Круэллы закрыта.'));
    const rareEl = h('div', { class: 'day' }, h('h3', {}, 'Редкая игрушка серии'),
      h('div', { class: 'day-row' }, cardEl(rare, () => buyAnywhere(rare), target === null),
        h('p', { class: 'muted' }, full ? 'Одна на группу за всю игру. Ёлка полная — ляжет подарком под ёлку.' : 'Одна на группу за всю игру. Вешается на любое свободное место.')));
    const memoInput = h('input', {
      type: 'text', maxlength: 60, value: memo, placeholder: 'Записка (видна на ТВ, до 60 знаков)', 'aria-label': 'Записка к игрушке',
      oninput: (e) => { memo = (e.target as HTMLInputElement).value; },
    });
    memoInput.hidden = !employee;
    // опрос перерисовывает страницу: не выбиваем РГ из поля, пока он пишет записку
    const caret = memoEl && document.activeElement === memoEl ? memoEl.selectionStart : null;
    memoEl = memoInput;
    const shopEl = h('section', { class: 'panel' },
      h('h2', {}, 'Лавка игрушек'),
      tree.tier === null ? h('p', {}, full ? 'Ёлка наряжена целиком! Игрушка дня и редкая лягут подарками под ёлку.' : 'Ярусы наряжены! Остались места для игрушки дня и редкой — или подарки под ёлку.')
        : h('p', { class: 'muted' }, `Открыт ${tree.tier}-й ярус, свободно мест: ${tree.free.length}. ${slot === null ? 'Нажмите место на ёлке.' : `Выбрано место ${slot}${onTier ? '' : ' — не на открытом ярусе: сюда только игрушка дня или редкая'}.`}`),
      day.free.length ? picker : null,
      day.free.length ? h('label', { class: 'who' }, 'Посвятить сотруднику',
        h('select', { onchange: (e) => { employee = (e.target as HTMLSelectElement).value; memoInput.hidden = !employee; } },
          h('option', { value: '' }, 'никому'), ...people.map((e) => h('option', { value: e.id, selected: e.id === employee }, e.shortName || e.name)))) : null,
      day.free.length ? memoInput : null,
      dayEl,
      rareEl,
      tree.tier === null ? null : h('h3', {}, `Игрушки ${tree.tier}-го яруса`),
      h('div', { class: 'cards' }, ...tree.options.map((c) => cardEl(c, () => {
        void run(`tree:${c.item.code}:${slot}`, confirmText(c.item, { tier: tierOfSlot(slot!), employee: whoName(), note: memo.trim() }));
      }, !onTier))));

    const gifts = h('section', { class: 'panel' }, h('h2', {}, 'Подарки под ёлку'),
      h('div', { class: 'cards' }, ...giftCards(s, f, group).map((c) => cardEl(c, () => void run(`gift:${c.item.code}`, confirmText(c.item, {}))))));

    // комната: примерка без запросов — листаем вещи места и цвета, комната сразу показывает выбранное
    const places = roomPlaces(s, f, group);
    const cur = places.find((p) => p.place === roomPlace)!;
    const ownedIndex = cur.owned ? cur.options.findIndex((o) => o.item.code === cur.owned!.item.code) : 0;
    const t = trying.get(roomPlace) ?? { index: Math.max(0, ownedIndex), color: cur.owned?.color ?? 0 };
    const opt = cur.options[t.index]!;
    const same = cur.owned?.item.code === opt.item.code && cur.owned.color === t.color;
    const setTry = (next: { index: number; color: number }) => { trying.set(roomPlace, next); render(s); };
    const preview = h('div', { class: 'room-preview' });
    renderRoom(preview, roomViewFor(f, group, { place: roomPlace, item: opt.item.code, color: t.color }), { mascot: group });
    const placeBtn = (p: (typeof places)[number]) => h('button', {
      type: 'button', class: `place-btn${p.place === roomPlace ? ' on' : ''}`, 'data-place': p.place,
      onclick: () => { roomPlace = p.place; render(s); },
    }, p.owned ? h('img', { src: iconPath(p.owned.item.art), alt: '' }) : h('span', { class: 'plus' }, '+'), h('span', {}, p.title));
    const label = same ? 'Уже стоит' : opt.state === 'closed' ? 'Лавка закрыта' : opt.state === 'poor' ? `Не хватает ${opt.lack}` : cur.owned?.item.code === opt.item.code ? 'Перекрасить' : 'Поставить';
    const palette = PALETTES[PALETTE_OF[roomPlace]];
    const roomEl = h('section', { class: 'panel room-panel' },
      h('h2', {}, 'Комната'),
      h('p', { class: 'muted' }, 'Листайте вещи и цвета — комната сразу показывает, как будет. Примерка ничего не покупает.'),
      preview,
      h('h3', {}, 'Уют — снежинки'), h('div', { class: 'place-row' }, ...places.filter((p) => p.currency === 'flakes').map(placeBtn)),
      h('h3', {}, 'Большое — ключики'), h('div', { class: 'place-row' }, ...places.filter((p) => p.currency === 'keys').map(placeBtn)),
      h('div', { class: 'place-detail' },
        h('h3', {}, cur.title, h('span', { class: 'muted' }, cur.owned ? ` · сейчас: ${cur.owned.item.name} (${colorOf(cur.owned.item, cur.owned.color).name})` : ' · пусто')),
        h('div', { class: 'carousel' },
          h('button', { type: 'button', class: 'arrow', 'aria-label': 'Предыдущая вещь', onclick: () => setTry({ index: (t.index + cur.options.length - 1) % cur.options.length, color: t.color }) }, '◀'),
          h('div', { class: 'card' }, icon(opt.item), h('div', { class: 'name' }, opt.item.name), h('div', { class: 'price' }, price(opt.item)),
            h('div', { class: 'muted' }, `${t.index + 1} из ${cur.options.length}`)),
          h('button', { type: 'button', class: 'arrow', 'aria-label': 'Следующая вещь', onclick: () => setTry({ index: (t.index + 1) % cur.options.length, color: t.color }) }, '▶')),
        h('div', { class: 'colors', role: 'radiogroup', 'aria-label': 'Цвет' }, ...Array.from({ length: COLORS }, (_, c) => {
          const b = h('button', { type: 'button', class: `color${c === t.color ? ' on' : ''}`, role: 'radio', 'aria-checked': String(c === t.color), title: palette[c]!.name, 'aria-label': palette[c]!.name, onclick: () => setTry({ index: t.index, color: c }) });
          b.style.background = palette[c]!.hex;
          return b;
        })),
        h('button', {
          type: 'button', class: opt.state === 'buy' && !same ? 'primary buy-room' : 'buy-room', disabled: same || opt.state !== 'buy' || spender.busy,
          onclick: () => void run(`${opt.item.shop}:${opt.item.code}:${t.color}`, confirmText(opt.item, { color: t.color, replaces: cur.owned })),
        }, label)));

    const mine = f.tree.hung.filter((x) => x.group === group);
    const nameOf = new Map(s.staff.map((e) => [e.id, e.shortName || e.name]));
    const list = h('section', { class: 'panel' }, h('h2', {}, `Наши игрушки на ёлке: ${mine.length}`),
      mine.length ? h('ul', { class: 'mine' }, ...mine.map((x) => {
        const item = CATALOG_BY_CODE.get(x.item)!;
        return h('li', {}, icon(item), h('span', {}, item.name), h('span', { class: 'muted' }, ` · ${tierOfSlot(x.slot)}-й ярус${x.employeeId ? ` · ${nameOf.get(x.employeeId) ?? ''}` : ''}`));
      })) : h('p', { class: 'muted' }, 'Пока ни одной. Первая — самая памятная!'));

    body.replaceChildren(wallet, payments, shopEl, gifts, roomEl, list);
    if (caret !== null) { memoInput.focus(); memoInput.setSelectionRange(caret, caret); }
  }

  store.subscribe(render);
  store.onStatus((st) => {
    if (st === 'offline') status.textContent = 'Нет связи с сервером. Последние данные на экране.';
    else if (st === 'key') showLogin('Ключ площади сменился. Войдите заново.');
    else if (status.textContent?.startsWith('Нет связи')) status.textContent = note;
  });
  store.start();
  void store.refresh();
}

showLogin();
