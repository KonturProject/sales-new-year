import { screenKey, type ScreenCommand, type Snapshot } from '@/data/api';
import { GROUPS } from '@/engine/types';
import type { AdminCtx } from './ctx';
import { ask, errorText, h, hhmm } from './dom';
import { screenLink } from './screen';
import { showBody } from './show';
import { showConfig } from '@/square/show';

const KIND_TITLE: Record<ScreenCommand['kind'], string> = {
  replay: 'Повторить последнюю покупку', salute: 'Салют', opening: 'Сцена открытия', snowball: 'Снежок', finale: 'Церемония финала',
  showAll: 'Показ целиком', showRooms: 'Только комнаты', showTour: 'Только облёт ёлки',
};

/** Вкладка «Экран»: сцены по кнопке на всех экранах и ключ экрана (ссылка показывается только по нажатию). */
export async function screenTab(ctx: AdminCtx): Promise<HTMLElement> {
  let snap: Snapshot = await ctx.snapshot();
  const alert = h('p', { role: 'alert', 'data-alert': 'screen' });
  const status = h('p', { role: 'status', 'data-status': 'screen' });
  const recent = h('ul', { class: 'log', 'data-screen-commands': true });
  const paint = () => {
    const last = [...snap.commands].sort((a, b) => b.id - a.id);
    recent.replaceChildren(...(last.length
      ? last.map((c) => h('li', {}, `${hhmm(c.at)} · ${KIND_TITLE[c.kind]}${c.group ? ` · ${c.group}` : ''}`))
      : [h('li', { class: 'muted' }, 'За последние 10 минут команд не было')]));
  };

  const send = async (kind: ScreenCommand['kind'], out: { alert: HTMLElement; status: HTMLElement } = { alert, status }) => {
    const { alert: al, status: st } = out;
    al.textContent = '';
    st.textContent = '';
    try {
      await ctx.session.call('screenCommand', { kind });
      snap = await ctx.snapshot();
      paint();
      st.textContent = `${KIND_TITLE[kind]}: отправлено на экраны`;
    } catch (e) {
      al.textContent = errorText(e);
    }
  };
  const button = (kind: ScreenCommand['kind'], out?: { alert: HTMLElement; status: HTMLElement }) =>
    h('button', { type: 'button', 'data-screen': kind, onclick: () => void send(kind, out) }, KIND_TITLE[kind]);

  // пульт часового показа (03.12): части, часы, секунды; сохраняется на сервере, экраны применяют на ближайшем опросе
  const cfg = showConfig(snap.show);
  const showAlert = h('p', { role: 'alert', 'data-alert': 'show' });
  const showStatus = h('p', { role: 'status', 'data-status': 'show' });
  const showOut = { alert: showAlert, status: showStatus };
  const flag = (key: 'on' | 'rooms' | 'shop' | 'tour') => {
    const box = h('input', { type: 'checkbox', 'data-show': key });
    box.checked = cfg[key];
    return box;
  };
  const num = (key: 'from' | 'to' | 'roomSec' | 'shopSec', min: number, max: number) =>
    h('input', { type: 'number', min, max, step: 1, inputmode: 'numeric', value: cfg[key], 'data-show': key });
  const f = { on: flag('on'), rooms: flag('rooms'), shop: flag('shop'), tour: flag('tour'), from: num('from', 0, 23), to: num('to', 1, 24), roomSec: num('roomSec', 10, 120), shopSec: num('shopSec', 10, 120) };
  const showForm = h('form', {
    'data-show-form': true,
    novalidate: true,
    onsubmit: async (e) => {
      e.preventDefault();
      showAlert.textContent = '';
      showStatus.textContent = '';
      const plan = showBody({
        on: f.on.checked, rooms: f.rooms.checked, shop: f.shop.checked, tour: f.tour.checked,
        from: f.from.value, to: f.to.value, roomSec: f.roomSec.value, shopSec: f.shopSec.value,
      });
      if ('error' in plan) {
        showAlert.textContent = plan.error;
        return;
      }
      try {
        await ctx.session.call('setShow', plan.body);
        snap = await ctx.snapshot();
        showStatus.textContent = 'Сохранено: экраны применят в течение минуты';
      } catch (err) {
        showAlert.textContent = errorText(err);
      }
    },
  },
  h('label', {}, 'Показ включён ', f.on),
  h('div', { class: 'buttons' }, h('label', {}, 'Комнаты ', f.rooms), h('label', {}, 'Лавка Круэллы ', f.shop), h('label', {}, 'Облёт ёлки ', f.tour)),
  h('div', { class: 'buttons' }, h('label', {}, 'С ', f.from), h('label', {}, ' до ', f.to), h('span', { class: 'muted' }, 'часов')),
  h('div', { class: 'buttons' }, h('label', {}, 'Секунд на комнату ', f.roomSec), h('label', {}, 'Секунд на лавку ', f.shopSec)),
  h('button', { type: 'submit' }, 'Сохранить'));

  // ссылка экрана: только по нажатию, в поле для копирования; уходит вместе с вкладкой, в консоль не пишется
  const linkBox = h('div', { class: 'screen-link', 'data-screen-link': true });
  const keyAlert = h('p', { role: 'alert', 'data-alert': 'key' });
  const showLink = (key: string, note: string) => {
    const field = h('input', { type: 'text', readonly: true, 'aria-label': 'Ссылка для экрана', value: screenLink(location.href, key) });
    const copy = h('button', {
      type: 'button',
      'data-copy-link': true,
      onclick: () => {
        void navigator.clipboard.writeText(field.value).then(
          () => { copy.textContent = 'Скопировано'; },
          () => { field.select(); copy.textContent = 'Выделено: Ctrl+C'; },
        );
      },
    }, 'Копировать');
    linkBox.replaceChildren(field, copy, h('p', { class: 'muted' }, note));
  };
  const current = h('button', {
    type: 'button',
    'data-show-link': true,
    onclick: () => {
      keyAlert.textContent = '';
      const key = screenKey.get();
      if (!key) keyAlert.textContent = 'Ключа нет: выйдите и войдите снова';
      else showLink(key, 'Откройте ссылку на ТВ или ноутбуке: экран запомнит ключ и уберёт его из адреса.');
    },
  }, 'Показать ссылку экрана');
  const rotate = h('button', {
    type: 'button',
    class: 'danger',
    'data-new-key': true,
    onclick: async () => {
      keyAlert.textContent = '';
      const yes = await ask('Сменить ключ экрана? Старые ссылки перестанут работать сразу: на всех ТВ и ноутбуках нужно открыть новую. РГ войдут на свою страницу заново.', 'Сменить ключ');
      if (!yes) return;
      try {
        const r = await ctx.session.call<{ screenKey: string }>('setScreenKey');
        screenKey.set(r.screenKey);
        showLink(r.screenKey, 'Новый ключ. Скопируйте ссылку сейчас и откройте её на экранах; прежние ссылки уже не работают.');
      } catch (e) {
        keyAlert.textContent = errorText(e);
      }
    },
  }, 'Новый ключ…');

  paint();
  return h('div', {},
    h('section', { class: 'panel' },
      h('h2', {}, 'Сцены на экранах'),
      h('p', { class: 'muted' }, 'Каждый экран покажет сцену в течение 15 секунд (по ближайшему опросу). Команда живёт 10 минут.'),
      h('div', { class: 'buttons' }, button('replay'), button('salute'), button('opening')),
      alert, status,
      h('h3', {}, 'Отправлено'),
      recent),
    h('section', { class: 'panel', 'data-show-panel': true },
      h('h2', {}, 'Часовой показ'),
      h('p', { class: 'muted' }, 'В первые 10 минут каждого часа промежутка, по рабочим дням, экраны сами показывают включённые части: комнаты групп, лавку Круэллы, облёт ёлки. Показ ничем не прерывается: сцены, пришедшие в это время, играют после.'),
      showForm, showAlert, showStatus,
      h('h3', {}, 'Запустить сейчас'),
      h('p', { class: 'muted' }, 'Сыграет на всех экранах, когда на площади нет сцены. Флажки выше на кнопки не влияют; плановый показ не отменяется.'),
      h('div', { class: 'buttons' }, button('showAll', showOut), button('showRooms', showOut), button('showTour', showOut))),
    h('section', { class: 'panel' },
      h('h2', {}, 'Ключ экрана'),
      h('p', { class: 'muted' }, `Без ключа экран площади не откроется: в данных ФИО. Ключ один на все экраны и на страницы РГ (${GROUPS.length} групп).`),
      h('div', { class: 'buttons' }, current, rotate),
      keyAlert,
      linkBox));
}
