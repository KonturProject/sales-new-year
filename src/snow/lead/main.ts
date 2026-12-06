import '@fontsource-variable/nunito';
import '@fontsource/marmelad';
import './lead.css';
import { h } from '@/admin/dom';
import { api, resolvePollMs, screenKey, serverToday, type Snapshot } from '@/data/api';
import { createStore } from '@/data/store';
import { finalKey, pendingFinal, readClosed, snowEvents, type SnowFeed, type SnowWeekN } from '@/engine/snow';
import type { GladeGame } from '../glade/game';
import { firstToday } from '../lines/memory';
import { resultsTable, startedWeeks } from '../results';
import { seenFinals } from '../seen';
import { soundButton } from '../sound/button';
import { createSoundEngine } from '../sound/engine';
import { readSound } from '../sound/pref';
import { MUSIC_CREDITS } from '../sound/tracks';
import { finalView, gladeView, snowFeed, type FinalView, type GladeView } from '../view';

/**
 * Страница руководства «Снегурочки»: поляна на весь экран по ключу экрана, без PIN. «📊 Итоги недели» — панель
 * поверх поляны, страница не удлиняется.
 */
const root = document.getElementById('app')!;

function noKey(): void {
  root.replaceChildren(h('p', { class: 'lead-note', 'data-no-key': '' }, 'Откройте ссылку из админки (вкладка «Снегурочки»)'));
}

async function start(): Promise<void> {
  if (!screenKey.get()) return noKey();
  const gladeEl = h('div', { class: 'lead-glade', 'data-lead-glade': '' });
  const title = h('h1', { class: 'lead-title' });
  const panel = h('section', { class: 'lead-results', 'data-results': '', hidden: true });
  const openBtn = h('button', { type: 'button', class: 'lead-open', 'data-results-open': '', onclick: () => toggle() }, '📊 Итоги недели');
  const offline = h('p', { class: 'lead-offline', 'data-lead-offline': '', hidden: true }, 'Нет связи с сервером — на экране последние данные');
  // звук: справа вверху; AudioContext — только после нажатия (спека части 4, раздел 8)
  const sound = createSoundEngine('', readSound({ getItem: (k) => localStorage.getItem(k) }));
  const soundBtn = soundButton(sound, { setItem: (k, v) => localStorage.setItem(k, v) });
  soundBtn.classList.add('lead-sound');
  const credits = h('p', { class: 'music-credits lead-credits' }, MUSIC_CREDITS);
  root.replaceChildren(gladeEl, title, openBtn, soundBtn, panel, credits, offline);
  const hush = () => sound.hush(document.visibilityState !== 'visible');
  document.addEventListener('visibilitychange', hush);
  hush();

  let last: Snapshot | null = null;
  let view: GladeView | null = null;
  let tab: SnowWeekN | null = null;
  let game: GladeGame | null = null;
  let prev: SnowFeed | null = null;
  let prevWeek: SnowWeekN | null = null;
  const local: Pick<Storage, 'getItem' | 'setItem'> = { getItem: (k) => localStorage.getItem(k), setItem: (k, v) => localStorage.setItem(k, v) };
  const seen = seenFinals(local);
  let playing = false;

  /** Финал на поляне; надпись сверху — «Итоги недели N», после — заголовок текущей недели. */
  function play(f: FinalView, after: () => void): void {
    if (!game) return;
    playing = true;
    title.textContent = f.header;
    game.playFinal(f, () => {
      playing = false;
      if (view) title.textContent = view.header;
      after();
    });
  }

  /** Диалог Снегурочек — первый показ поляны за день в этом браузере (спека части 4, раздел 9). */
  function greetToday(): void {
    if (game && last && firstToday(local, serverToday(last))) game.greet();
  }

  /** Неувиденный финал — при открытии страницы (замысел 4.3); после него — следующий неувиденный. */
  function playPending(): void {
    if (!game || !last || playing) return;
    const closed = last.snow?.closed ?? {};
    const w = pendingFinal(closed, seen.keys());
    const c = w === null ? null : readClosed(closed, w);
    const f = w === null ? null : finalView(last, w, null);
    if (w === null || !c || !f) return;
    seen.add(finalKey(w, c));
    play(f, playPending);
  }

  /** «Повторить финал» из «Итогов недели»: панель закрывается, финал играет заново, просмотр не отмечается. */
  function replay(week: SnowWeekN): void {
    const f = last && !playing ? finalView(last, week, null) : null;
    if (!f) return;
    toggle(false);
    play(f, () => {});
  }

  function renderPanel(): void {
    if (panel.hidden) return;
    if (!last) {
      panel.replaceChildren(h('div', { class: 'row' }, h('b', {}, 'Загружаем…'), closeBtn()));
      return;
    }
    const weeks = startedWeeks(serverToday(last));
    if (!weeks.length) {
      panel.replaceChildren(h('div', { class: 'row' }, h('b', {}, 'Игра начнётся 07.12'), closeBtn()));
      return;
    }
    const week = tab !== null && weeks.includes(tab) ? tab : weeks.includes(view?.week ?? 1) ? view!.week : weeks.at(-1)!;
    const t = resultsTable(last, week);
    const tabs = weeks.map((n) => h('button', {
      type: 'button', class: 'tab', 'data-week-tab': String(n), 'aria-pressed': String(n === week),
      onclick: () => { tab = n; renderPanel(); },
    }, `Неделя ${n}`));
    const cols = ['fact', 'plan', 'pct', 'candies', 'threshold'] as const;
    panel.replaceChildren(
      h('div', { class: 'row' }, ...tabs, closeBtn()),
      h('table', {},
        h('thead', {}, h('tr', {}, ...['Группа', 'Факт', 'План', '%', 'Конфеты', 'Порог'].map((c) => h('th', {}, c)))),
        h('tbody', {}, ...t.rows.map((r) => h('tr', { 'data-group': r.group }, h('td', {}, r.title), ...cols.map((c) => h('td', { 'data-col': c }, r[c])))))),
      ...(t.leader ? [h('p', { class: 'leader' }, t.leader)] : []),
      ...(readClosed(last.snow?.closed ?? {}, week) && game
        ? [h('button', { type: 'button', class: 'replay', 'data-final-replay': '', onclick: () => replay(week) }, 'Повторить финал')]
        : []),
      h('p', { class: 'muted' }, t.updated));
  }

  function closeBtn(): HTMLElement {
    return h('button', { type: 'button', class: 'close', 'data-results-close': '', 'aria-label': 'Закрыть', onclick: () => toggle(false) }, '✕');
  }

  function toggle(on = panel.hidden): void {
    panel.hidden = !on;
    renderPanel();
  }

  function render(s: Snapshot): void {
    last = s;
    view = gladeView(s, null);
    if (!playing) title.textContent = view.header;
    const feed = snowFeed(s, view.week);
    if (view.week !== prevWeek) prev = null;
    const events = view.phase === 'running' ? snowEvents(prev, feed, view.week) : [];
    prev = feed;
    prevWeek = view.week;
    game?.update(view, events);
    renderPanel();
    playPending();
    greetToday();
  }

  const store = createStore({
    fetchSnapshot: (since) => api.get(since),
    pollMs: resolvePollMs(location.search, { dev: import.meta.env.DEV, hostname: location.hostname }),
  });
  store.subscribe(render);
  store.onStatus((s) => {
    offline.hidden = s !== 'offline';
    if (s !== 'key') return;
    // ключ сменили в админке: данные больше не придут — так и сказать, старый ключ забыть
    store.stop();
    screenKey.forget();
    root.append(h('p', { class: 'lead-note lead-stale', 'data-lead-note': '' }, 'Ссылка устарела — возьмите новую в админке (вкладка «Снегурочки»)'));
  });
  store.start();

  // надписи рисует Phaser: ждём шрифты, иначе встанут запасным шрифтом
  await Promise.race([
    Promise.all([document.fonts.load("900 20px 'Nunito Variable'"), document.fonts.load('20px Marmelad')]),
    new Promise((r) => setTimeout(r, 3000)),
  ]);
  try {
    const { createGladeGame } = await import('../glade/game');
    game = await createGladeGame(gladeEl, { sound });
    if (view) game.update(view, []);
    playPending();
    greetToday();
    renderPanel();
  } catch {
    gladeEl.replaceChildren(h('p', { class: 'lead-note' }, 'Поляну не удалось загрузить — обновите страницу'));
  }
}

void start();
