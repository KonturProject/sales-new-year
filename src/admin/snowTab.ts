import { screenKey, serverToday, type Snapshot } from '@/data/api';
import { SNOW_WEEKS } from '@/engine/config';
import { formatRub } from '@/engine/format';
import { candies, closedResult, readClosed, type WeekKey } from '@/engine/snow';
import { GROUPS, type DateStr, type GroupCode } from '@/engine/types';
import type { AdminCtx } from './ctx';
import { ask, errorText, h } from './dom';
import { snowBody, snowCells, snowFacts, WEEK_KEYS, type SnowCells } from './snow';
import { leadLink } from './screen';
import { THEME } from './theme';

const short = (d: DateStr) => `${d.slice(8)}.${d.slice(5, 7)}`;

/** «факт 123 456 ₽ · 35%» по сохранённому плану; без плана — только рубли. */
function factText(kop: number, planKop: number | undefined): string {
  const c = candies(kop, planKop);
  return c ? `факт ${formatRub(kop)} · ${Math.floor(c.pct)}%` : `факт ${formatRub(kop)}`;
}

/** Вкладка «Снегурочки»: планы недель в рублях по группам и порог недели; под клеткой — факт недели. */
export async function snowTab(ctx: AdminCtx): Promise<HTMLElement> {
  let snapshot = await ctx.snapshot();
  const cells = snowCells(snapshot.snow);
  const status = h('p', { role: 'status' });
  const alert = h('p', { role: 'alert', class: 'bad' });

  const planInputs = {} as Record<WeekKey, Record<GroupCode, HTMLInputElement>>;
  const factLines = {} as Record<WeekKey, Record<GroupCode, HTMLElement>>;
  for (const w of WEEK_KEYS) {
    planInputs[w] = {} as Record<GroupCode, HTMLInputElement>;
    factLines[w] = {} as Record<GroupCode, HTMLElement>;
    for (const g of GROUPS) {
      planInputs[w][g] = h('input', {
        type: 'text', value: cells.plans[w][g], inputmode: 'decimal', autocomplete: 'off',
        'data-snow-plan': `${w}:${g}`, 'aria-label': `Неделя ${w}, ${g}: план в рублях`,
      });
      factLines[w][g] = h('small', { class: 'muted', 'data-snow-fact': `${w}:${g}` });
    }
  }
  const thresholdInputs = Object.fromEntries(WEEK_KEYS.map((w) => [w, h('input', {
    type: 'text', value: cells.threshold[w], inputmode: 'numeric', autocomplete: 'off',
    'data-snow-threshold': w, 'aria-label': `Порог недели ${w}, % плана`,
  })])) as Record<WeekKey, HTMLInputElement>;

  /** факты — по сохранённым планам из снимка */
  const paintFacts = (s: Snapshot) => {
    const facts = snowFacts(s);
    for (const w of WEEK_KEYS) for (const g of GROUPS) factLines[w][g].textContent = factText(facts[w][g], s.snow?.plans[w]?.[g]);
  };
  paintFacts(snapshot);

  const head = h('tr', {}, h('th', {}, 'Группа'), ...SNOW_WEEKS.map((wk) => h('th', {}, `Неделя ${wk.n} · ${short(wk.from)}–${short(wk.to)}`)));
  const rows = GROUPS.map((g) => h(
    'tr',
    {},
    h('th', {}, `${g} · ${THEME[g].species}`),
    ...WEEK_KEYS.map((w) => h('td', {}, h('div', { class: 'snow-cell' }, planInputs[w][g], factLines[w][g]))),
  ));
  const thresholdRow = h('tr', { class: 'snow-threshold' }, h('th', {}, 'Порог, % плана'), ...WEEK_KEYS.map((w) => h('td', {}, thresholdInputs[w])));

  const read = (): SnowCells => ({
    plans: Object.fromEntries(WEEK_KEYS.map((w) => [w, Object.fromEntries(GROUPS.map((g) => [g, planInputs[w][g].value]))])) as SnowCells['plans'],
    threshold: Object.fromEntries(WEEK_KEYS.map((w) => [w, thresholdInputs[w].value])) as SnowCells['threshold'],
  });

  const save = async () => {
    status.textContent = '';
    alert.textContent = '';
    const body = snowBody(read());
    if ('error' in body) {
      alert.textContent = body.error;
      return;
    }
    try {
      await ctx.session.call('setSnow', body);
      snapshot = await ctx.snapshot();
      paintFacts(snapshot);
      status.textContent = `Сохранено в ${new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}`;
    } catch (e) {
      alert.textContent = errorText(e);
    }
  };

  // итоги недель: состояние и «Подвести / Переподвести неделю» (после её воскресенья)
  const weeksBox = h('section', { class: 'snow-weeks', 'data-snow-weeks': '' });
  const weeksAlert = h('p', { role: 'alert', class: 'bad' });
  const winnersText = (w: (typeof SNOW_WEEKS)[number]['n']) => {
    const c = readClosed(snapshot.snow?.closed ?? {}, w);
    if (!c) return '';
    const ws = closedResult(c).winners.map((g) => `${g} · ${THEME[g].species}`);
    return ws.length ? `победител${ws.length > 1 ? 'и' : 'ь'} ${ws.join(', ')}` : 'порог не взял никто';
  };
  const paintWeeks = () => {
    const today = serverToday(snapshot);
    weeksBox.replaceChildren(
      h('h3', {}, 'Итоги недель'),
      h('p', { class: 'muted' }, 'Неделю подводит сервер, когда загружен файл оплат за её воскресенье. Кнопка — если файла нет или итог надо пересчитать: зрители увидят финал снова.'),
      ...SNOW_WEEKS.map((wk) => {
        const key = String(wk.n) as WeekKey;
        const c = readClosed(snapshot.snow?.closed ?? {}, wk.n);
        const state = c ? `подведена ${c.at.slice(8, 10)}.${c.at.slice(5, 7)} ${c.at.slice(11, 16)}, ${winnersText(wk.n)}`
          : today < wk.from ? 'ещё не началась' : today <= wk.to ? 'идёт' : 'ждёт файла за воскресенье';
        const btn = today > wk.to
          ? [h('button', { type: 'button', 'data-close-week': key, onclick: () => void closeWeek(wk.n, c !== null) }, c ? 'Переподвести неделю' : 'Подвести неделю')]
          : [];
        return h('div', { class: 'snow-week', 'data-snow-week': key }, h('b', {}, `Неделя ${wk.n} · ${short(wk.from)}–${short(wk.to)}`), h('span', { 'data-week-state': key }, state), ...btn);
      }),
      weeksAlert,
    );
  };
  const closeWeek = async (n: number, again: boolean) => {
    weeksAlert.textContent = '';
    const yes = await ask(
      again ? `Переподвести неделю ${n} по текущим данным? Прежний итог заменится, и зрители увидят финал снова.` : `Подвести неделю ${n} по текущим данным? Зрители увидят финал недели.`,
      again ? 'Переподвести' : 'Подвести',
    );
    if (!yes) return;
    try {
      await ctx.session.call('closeWeek', { week: String(n) });
      snapshot = await ctx.snapshot();
      paintWeeks();
    } catch (e) {
      weeksAlert.textContent = errorText(e);
    }
  };
  paintWeeks();

  // ссылка для руководства: только по нажатию, в поле для копирования (как ссылка экрана во вкладке «Экран»)
  const leadBox = h('div', { class: 'screen-link', 'data-lead-link': true });
  const leadAlert = h('p', { role: 'alert' });
  const showLead = h('button', {
    type: 'button',
    'data-show-lead-link': true,
    onclick: () => {
      leadAlert.textContent = '';
      const key = screenKey.get();
      if (!key) {
        leadAlert.textContent = 'Ключа нет: выйдите и войдите снова';
        return;
      }
      const field = h('input', { type: 'text', readonly: true, 'aria-label': 'Ссылка для руководства', value: leadLink(location.href, key) });
      const copy = h('button', {
        type: 'button',
        onclick: () => {
          void navigator.clipboard.writeText(field.value).then(
            () => { copy.textContent = 'Скопировано'; },
            () => { field.select(); copy.textContent = 'Выделено: Ctrl+C'; },
          );
        },
      }, 'Копировать');
      leadBox.replaceChildren(field, copy);
    },
  }, 'Показать ссылку');
  const lead = h('section', { class: 'snow-lead' },
    h('h3', {}, 'Ссылка для руководства'),
    h('p', { class: 'muted' }, 'Без PIN, по ключу экрана. Держите у себя, никому не пересылайте.'),
    showLead, leadBox, leadAlert);

  const form = h(
    'form',
    {
      class: 'snow-form',
      onsubmit: (e) => {
        e.preventDefault();
        void save();
      },
    },
    h('h2', {}, 'Снегурочки на максималках — планы недели в рублях'),
    h('p', { class: 'muted' }, '1% плана недели = 1 конфета. Пустая клетка — план не задан. Порог — сколько процентов плана нужно, чтобы бороться за победу. Суммы — целой строкой, без пробелов: 345678 или 345678,50.'),
    h('div', { class: 'table-wrap' }, h('table', { class: 'bulk snow-table' }, h('thead', {}, head), h('tbody', {}, ...rows, thresholdRow))),
    h('button', { type: 'submit' }, 'Сохранить'),
    status,
    alert,
  );
  return h('div', {}, form, weeksBox, lead);
}
