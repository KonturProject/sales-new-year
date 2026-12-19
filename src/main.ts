import '@fontsource-variable/nunito';
import '@fontsource/marmelad';
import './hud/hud.css';
import * as Phaser from 'phaser';
import { api, backendUrl, resolvePollMs, screenKey, type Snapshot } from '@/data/api';
import { reloadForBuild, watchBuild } from '@/data/build';
import { createClock } from '@/data/clock';
import { createStore, type LinkStatus } from '@/data/store';
import { DEMOS, demoSnapshot, type DemoName } from '@/demo/demo';
import { createHud } from '@/hud/hud';
import { soundButton } from '@/hud/sound';
import { createFinaleMusic } from '@/square/FinaleMusic';
import { readSquareSound } from '@/square/finale/music';
import { lightButton, lightMode, toggleLight } from '@/hud/light';
import { previewBar, previewMissing } from '@/hud/preview';
import { startStats } from '@/hud/stats';
import { SquareScene, type Feed } from '@/square/SquareScene';
import { previewSnapshots, readPreview } from '@/square/finale/preview';
import { planRect } from '@/square/rig';

const query = new URLSearchParams(location.search);
const readStore = (k: string) => localStorage.getItem(k);
const writeStore = (k: string, v: string | null) => { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); };
/** лёгкий режим: `?quality=low` или кнопка «Лёгкий режим» (выбор запоминается на этом компьютере) */
const low = lightMode(query, readStore);
const demo = (DEMOS as readonly string[]).includes(query.get('demo') ?? '') ? (query.get('demo') as DemoName) : null;
const clock = createClock();
/** предпросмотр финала из админки: окно `?preview=finale`, данные — от открывшей его вкладки «Финал» */
const preview = query.get('preview') === 'finale';
const previewData = preview ? readPreview(window) : null;
/** ускорение времени площади — только для проверок в демо и предпросмотре (`?demo=…&speed=8`) */
const speed = demo || preview ? Math.min(16, Math.max(1, Number(query.get('speed')) || 1)) : 1;

/** Номер последней показанной покупки: после перезагрузки экран доигрывает только то, что пропустил. */
const SEEN_KEY = 'squareSeenPurchase';
function seenStore(persist: boolean): Feed['seen'] {
  let mem: number | null = null;
  return {
    get() {
      if (!persist) return mem;
      try { const v = Number(localStorage.getItem(SEEN_KEY)); return Number.isInteger(v) && v > 0 ? v : null; } catch { return mem; }
    },
    set(id) {
      mem = id;
      if (persist) try { localStorage.setItem(SEEN_KEY, String(id)); } catch { /* приватное окно */ }
    },
  };
}

function feedFor(): Feed {
  // сцена подписывается позже (после загрузки картинок): последний снимок и связь отдаются и ей
  const snapshotSubs: ((s: Snapshot) => void)[] = [];
  const linkSubs: ((l: LinkStatus) => void)[] = [];
  let lastSnapshot: Snapshot | null = null;
  let lastLink: LinkStatus | null = null;
  const emitSnapshot = (s: Snapshot) => { lastSnapshot = s; for (const cb of snapshotSubs) cb(s); };
  const emitLink = (l: LinkStatus) => { lastLink = l; for (const cb of linkSubs) cb(l); };
  let receivedAt = new Date();
  const base = {
    onSnapshot: (cb: (s: Snapshot) => void) => { snapshotSubs.push(cb); if (lastSnapshot) cb(lastSnapshot); },
    onLink: (cb: (l: LinkStatus) => void) => { linkSubs.push(cb); if (lastLink) cb(lastLink); },
    now: () => clock.nowIso(),
    receivedAt: () => receivedAt,
    low,
    unset: false,
    speed,
  };
  if (previewData) {
    // площадь до финала, потом — финал «сейчас» с черновиком фразы: играет церемония; на сервер не ходим
    const { base: before, final } = previewSnapshots(previewData, previewData.snapshot.serverNow);
    clock.sync(before.serverNow);
    emitSnapshot(before);
    emitLink('ok');
    const wait = setInterval(() => {
      if (!(window as unknown as { __square?: { prev: unknown } }).__square?.prev) return;
      clearInterval(wait);
      setTimeout(() => emitSnapshot(final), 1500 / speed);
    }, 200);
    return { ...base, seen: seenStore(false) };
  }
  if (demo) {
    const s = demoSnapshot(demo);
    clock.sync(s.serverNow);
    emitSnapshot(s);
    emitLink('ok');
    // только в демо: проверки подают следующий снимок, как будто его прислал сервер
    (window as unknown as { __push: (n: Snapshot) => void }).__push = (n) => { clock.sync(n.serverNow); receivedAt = new Date(); emitSnapshot(n); };
    return { ...base, seen: seenStore(false) };
  }
  if (!backendUrl()) return { ...base, unset: true, seen: seenStore(false) };
  if (!screenKey.get()) {
    emitLink('key');
    return { ...base, seen: seenStore(true) };
  }
  const store = createStore({
    fetchSnapshot: (since) => api.get(since),
    pollMs: resolvePollMs(location.search, { dev: import.meta.env.DEV, hostname: location.hostname }),
    onServerNow: (now) => { clock.sync(now); receivedAt = new Date(); },
  });
  store.subscribe(emitSnapshot);
  store.onStatus(emitLink);
  store.start();
  return { ...base, seen: seenStore(true) };
}

async function start(): Promise<void> {
  const root = document.getElementById('app')!;
  root.replaceChildren();
  if (preview && !previewData) {
    previewMissing(root);
    return;
  }
  const game = document.createElement('div');
  game.id = 'game';
  document.body.prepend(game);
  const hud = createHud(root);
  // музыка финала (спека 9): по умолчанию выключена; на ТВ кнопка — при движении мыши, в окне репетиции — всегда
  const music = createFinaleMusic('', readSquareSound({ getItem: (k) => localStorage.getItem(k) }));
  soundButton(root, music, { setItem: (k, v) => localStorage.setItem(k, v) }, preview);
  lightButton(root, low, () => {
    const next = toggleLight(readStore, writeStore);
    // выбор не запомнился (приватное окно) — переносим его в адрес; иначе адрес без ?quality, чтобы решал выбор
    const url = new URL(location.href);
    url.searchParams.delete('quality');
    if (lightMode(url.searchParams, readStore) !== next) url.searchParams.set('quality', next ? 'low' : 'high');
    if (url.href === location.href) location.reload();
    else location.replace(url.href);
  });
  // шрифты табличек рисует Phaser: ждём их, иначе надписи встанут запасным шрифтом
  await Promise.race([
    Promise.all([document.fonts.load("900 29px 'Nunito Variable'"), document.fonts.load('30px Marmelad')]),
    new Promise((r) => setTimeout(r, 3000)),
  ]);
  const dpr = low ? 1 : Math.min(window.devicePixelRatio || 1, 1.5);
  const phaser = new Phaser.Game({
    type: query.get('renderer') === 'canvas' ? Phaser.CANVAS : Phaser.AUTO,
    parent: 'game', backgroundColor: '#141a3a', banner: false, audio: { noAudio: true },
    scale: { mode: Phaser.Scale.NONE, width: innerWidth * dpr, height: innerHeight * dpr, zoom: 1 / dpr },
    render: { antialias: true, powerPreference: 'low-power' },
    fps: { target: 60, limit: 60 },
    scene: new SquareScene(feedFor(), hud, music),
  });
  // вывеска, свиток и строка свежести стоят у краёв картинки, а не окна: на широком окне по бокам поля
  const placeHud = () => {
    const r = planRect(innerWidth, innerHeight);
    for (const [k, v] of Object.entries(r)) document.documentElement.style.setProperty(`--pic-${k}`, `${Math.max(0, Math.round(v))}px`);
  };
  placeHud();
  addEventListener('resize', () => {
    phaser.scale.resize(innerWidth * dpr, innerHeight * dpr);
    placeHud();
  });
  if (query.has('stats')) startStats(phaser);
  if (preview) {
    // «Сыграть ещё раз» — заново с площади до финала: окно перезагружается, данные админки на месте (opener тот же)
    previewBar(root, { replay: () => location.reload(), fullscreen: () => void document.documentElement.requestFullscreen?.().catch(() => {}) });
    return;
  }
  watchBuild((b) => reloadForBuild(b));
}

void start();
