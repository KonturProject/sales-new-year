// Проверка экрана площади: поднимает vite (и мок-бэкенд для перезагрузки посреди сцены), открывает системный Chrome/Edge.
// Все демо на 1920×1080 и 1366×768: нет прокрутки и ошибок, 66 мест внутри контура ёлки, таблички не налезают друг на друга
// и на вывеску; сцена покупки доигрывает до «все дома», повторный снимок ничего не запускает, перезагрузка посреди сцены
// оставляет игрушку на месте. Запуск: npm run check:render (OUT=папка — снимки).
import { existsSync, mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { MOCK_ADMIN_PIN, MOCK_SCREEN_KEY, startMockBackend } from './mock-backend.mjs';

const browserPath = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].find((p) => p && existsSync(p));
if (!browserPath) throw new Error('Не найден Chrome/Edge: задайте CHROME_PATH');

const OUT = process.env.OUT;
/** ONLY=часть названия — прогнать только эти сценарии (при работе над одним) */
const ONLY = process.env.ONLY;
/** SHARD=1/3 — каждый третий сценарий, начиная с первого: три части можно гнать рядом (вместе — все сценарии) */
const [shard, shards] = (process.env.SHARD ?? '1/1').split('/').map(Number);
let turn = 0;
if (OUT) mkdirSync(OUT, { recursive: true });
const DEMOS = ['start', 'early', 'middle', 'late', 'full', 'weekend', 'grinch', 'finale', 'empty'];
const SIZES = [{ width: 1920, height: 1080 }, { width: 1366, height: 768 }];
const failures = [];

// за файлами не следим: любая запись в папку проекта (хоть в work/) перезагружала бы страницу посреди сценария
const server = await createServer({ logLevel: 'error', server: { port: 0, watch: null } });
await server.listen();
const base = `http://localhost:${server.httpServer.address().port}/`;
const browser = await chromium.launch({ executablePath: browserPath });

/** `allow` — ожидаемые сообщения консоли (сценарий сам портит сеть). */
async function scenario(name, viewport, fn, allow = null) {
  if (ONLY && !name.includes(ONLY)) return;
  if (turn++ % shards !== shard - 1) return;
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  const fail = (m) => failures.push(`${name}: ${m}`);
  const check = (ok, m) => { if (!ok) fail(m); };
  page.on('pageerror', (e) => fail(`pageerror: ${e.message}`));
  page.on('console', (m) => { if ((m.type() === 'error' || m.type() === 'warning') && !allow?.test(m.text())) fail(`${m.type()}: ${m.text().slice(0, 160)}`); });
  try {
    await fn({ page, check, fail });
  } catch (e) {
    fail(`сценарий прервался: ${e.message.split('\n')[0]}`);
  } finally {
    await context.close();
  }
  // причина — сразу под строкой сценария: прогон долгий, до общего списка в конце ждать незачем
  const mine = failures.filter((f) => f.startsWith(`${name}:`));
  console.log([`${mine.length ? '✗' : '✓'} ${name}`, ...mine.map((f) => `    ${f.slice(name.length + 2)}`)].join('\n'));
}

const ready = (page) => page.waitForFunction(() => window.__square?.prev, null, { timeout: 30_000 });
const settled = (page, timeout = 45_000) => page.waitForFunction(
  () => window.__square.settledForChecks, null, { timeout },
);

/** Места внутри контура ёлки; таблички — прямоугольники в мире; вывеска и строка свежести — тоже в мире. */
const geometry = (page) => page.evaluate(() => {
  const sq = window.__square;
  const tree = sq.kit.tree;
  const img = tree.image;
  const outside = [];
  for (let n = 1; n <= tree.slotCount; n++) {
    const p = tree.slot(n);
    const lx = (p.x - img.x) / img.scaleX + img.originX * img.width;
    const ly = (p.y - img.y) / img.scaleY + img.originY * img.height;
    if (sq.textures.getPixelAlpha(Math.round(lx), Math.round(ly), 'tree') < 200) outside.push(n);
  }
  const cam = sq.cameras.main;
  const dpr = sq.game.config.width / innerWidth;
  const toWorld = (r) => ({ x: cam.worldView.x + (r.left * dpr) / cam.zoom, y: cam.worldView.y + (r.top * dpr) / cam.zoom, w: (r.width * dpr) / cam.zoom, h: (r.height * dpr) / cam.zoom });
  const plates = Object.values(sq.kit.houses).map((h) => { const b = h.plate.getBounds(); return { g: h.group, x: b.x, y: b.y, w: b.width, h: b.height }; });
  const dom = ['.sign', '.fresh'].map((s) => document.querySelector(s)).filter((e) => e && !e.hidden && e.getBoundingClientRect().width).map((e) => ({ g: e.className, ...toWorld(e.getBoundingClientRect()) }));
  return { slots: tree.slotCount, outside, plates, dom, scroll: document.documentElement.scrollWidth > innerWidth || document.documentElement.scrollHeight > innerHeight };
});
const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

try {
  for (const viewport of SIZES) {
    for (const demo of DEMOS) {
      await scenario(`демо ${demo} ${viewport.width}×${viewport.height}`, viewport, async ({ page, check }) => {
        await page.goto(`${base}?demo=${demo}`, { waitUntil: 'load' });
        await ready(page);
        await settled(page);
        await page.waitForTimeout(800);
        const g = await geometry(page);
        check(!g.scroll, 'прокрутка');
        check(g.slots === 66, `мест на ёлке ${g.slots}`);
        check(g.outside.length === 0, `места вне ёлки: ${g.outside.join(',')}`);
        for (let i = 0; i < g.plates.length; i++) for (let j = i + 1; j < g.plates.length; j++) check(!hit(g.plates[i], g.plates[j]), `таблички ${g.plates[i].g} и ${g.plates[j].g} налезают`);
        for (const p of g.plates) for (const d of g.dom) check(!hit(p, d), `табличка ${p.g} под «${d.g}»`);
        if (demo === 'full') {
          // волна 2б: вещи домиков живут в комнате — снаружи их нет
          const outside = await page.evaluate(() => window.__square.children.list.filter((o) => o.texture?.key === 'things' && String(o.frame?.name).startsWith('decor-')).length);
          check(outside === 0, `вещей снаружи домиков: ${outside}`);
        }
        if (OUT) await page.screenshot({ path: `${OUT}/${demo}-${viewport.width}.png` });
      });
    }
  }

  await scenario('сцена покупки и платёжки на демо: доигрывает, все дома; тот же снимок — ничего', SIZES[0], async ({ page, check }) => {
    await page.goto(`${base}?demo=middle`, { waitUntil: 'load' });
    await ready(page);
    await settled(page);
    const id = await page.evaluate(() => {
      const s = window.__square.prev.snapshot;
      const free = window.__square.prev.facts.tree.free[0];
      const tier = free <= 20 ? 1 : free <= 36 ? 2 : free <= 49 ? 3 : free <= 59 ? 4 : 5;
      const id = Math.max(...s.purchases.map((x) => x.id)) + 1;
      const today = s.serverNow.slice(0, 10);
      window.__push({
        ...s, version: s.version + 1, lastPaymentAt: s.serverNow,
        purchases: [...s.purchases, { id, at: s.serverNow, date: today, group: 'СР5', shop: 'tree', item: (tier - 1) * 6 + 1, slot: free, employeeId: null, cancelledAt: null }],
        provisional: [...s.provisional.filter((x) => !(x.group === 'СР1' && x.date === today)), { date: today, group: 'СР1', count: 9 }],
      });
      return id;
    });
    check(await page.evaluate(() => window.__square.busy), 'сцена не началась');
    await settled(page);
    check(await page.evaluate((n) => window.__square.kit.tree.isShown(n), id), 'игрушка не на ёлке');
    await page.evaluate(() => window.__push(window.__square.prev.snapshot));
    await page.waitForTimeout(400);
    check(!(await page.evaluate(() => window.__square.busy)), 'повторный снимок запустил сцену');
  });

  await scenario('жизнь в покое: за 60 с нет окна в 3 с без движения маскотов', SIZES[1], async ({ page, check }) => {
    await page.goto(`${base}?demo=middle`, { waitUntil: 'load' });
    await ready(page);
    await settled(page);
    const still = await page.evaluate(async () => {
      const sig = () => Object.values(window.__square.kit.mascots).map((m) => [Math.round(m.x), Math.round(m.y), Math.round(m.lift), m.sprite.frame.name, m.sprite.scaleX.toFixed(3), m.sprite.scaleY.toFixed(3), m.sprite.flipX, m.sprite.angle.toFixed(1)].join(',')).join('|');
      let last = sig(); let since = performance.now(); let worst = 0;
      const end = performance.now() + 60_000;
      while (performance.now() < end) {
        await new Promise((r) => setTimeout(r, 100));
        const now = sig();
        if (now !== last) { worst = Math.max(worst, performance.now() - since); since = performance.now(); last = now; }
      }
      return Math.max(worst, performance.now() - since);
    });
    check(still < 3000, `окно без движения ${Math.round(still)} мс`);
  });

  await scenario('свиток: выезжает, ёлку и таблички не закрывает', SIZES[0], async ({ page, check }) => {
    await page.goto(`${base}?demo=middle`, { waitUntil: 'load' });
    await ready(page);
    await settled(page);
    await page.evaluate(() => window.__square.showScroll());
    await page.waitForTimeout(900);
    const r = await page.evaluate(() => {
      const sq = window.__square;
      const el = document.querySelector('.scroll');
      if (!el || el.hidden) return null;
      const cam = sq.cameras.main;
      const dpr = sq.game.config.width / innerWidth;
      const b = el.getBoundingClientRect();
      const box = { x: cam.worldView.x + (b.left * dpr) / cam.zoom, y: cam.worldView.y + (b.top * dpr) / cam.zoom, w: (b.width * dpr) / cam.zoom, h: (b.height * dpr) / cam.zoom };
      const t = sq.kit.tree.image.getBounds();
      const plates = Object.values(sq.kit.houses).map((h) => { const p = h.plate.getBounds(); return { g: h.group, x: p.x, y: p.y, w: p.width, h: p.height }; });
      return { box, tree: { x: t.x, y: t.y, w: t.width, h: t.height }, plates, rows: el.querySelectorAll('li').length, title: el.querySelector('.scroll-title')?.textContent };
    });
    check(r !== null, 'свиток не появился');
    if (!r) return;
    check(r.rows > 0, 'свиток пустой');
    check(!hit(r.box, r.tree), 'свиток закрывает ёлку');
    for (const p of r.plates) check(!hit(r.box, p), `свиток закрывает табличку ${p.g}`);
    if (OUT) await page.screenshot({ path: `${OUT}/scroll-1920.png` });
  });

  await scenario('Canvas без WebGL (?renderer=canvas): площадь без ошибок, таблички с подложкой', SIZES[1], async ({ page, check }) => {
    await page.goto(`${base}?demo=middle&renderer=canvas`, { waitUntil: 'load' });
    await ready(page);
    await settled(page);
    const r = await page.evaluate(() => ({ type: window.__square.game.renderer.type, plates: ['СР1', 'СР2', 'СР3', 'СР5', 'СР6', 'СР9'].every((g) => window.__square.textures.exists(`plate-${g}`)) }));
    check(r.type === 1, `рендер не Canvas (${r.type})`);
    check(r.plates, 'у табличек нет подложки');
    if (OUT) await page.screenshot({ path: `${OUT}/canvas-1366.png` });
  });

  await scenario('покупка вещи комнаты (волна 2б): комната открывается поверх площади с новой вещью, закрывается, все дома', SIZES[0], async ({ page, check }) => {
    await page.goto(`${base}?demo=middle`, { waitUntil: 'load' });
    await ready(page);
    await settled(page);
    // картинки комнат — с задержкой, как первая загрузка на медленной сети: комната не должна проявиться пустой рамкой
    await page.route(/\/assets\/room\//, async (route) => { await new Promise((r) => setTimeout(r, 1200)); await route.continue().catch(() => {}); });
    await page.evaluate(() => {
      const o = document.querySelector('.room-overlay');
      window.__roomBlank = null;
      new MutationObserver(() => {
        if (!o.hidden && window.__roomBlank === null) window.__roomBlank = [...o.querySelectorAll('.room-bg, .room-thing')].filter((i) => !i.complete || !i.naturalWidth).length;
      }).observe(o, { attributes: true, attributeFilter: ['hidden'] });
    });
    await page.evaluate(() => {
      const s = window.__square.prev.snapshot;
      const id = Math.max(...s.purchases.map((x) => x.id)) + 1;
      const today = s.serverNow.slice(0, 10);
      window.__push({ ...s, version: s.version + 1, purchases: [...s.purchases, { id, at: s.serverNow, date: today, group: 'СР5', shop: 'cellar', item: 315, slot: null, employeeId: null, cancelledAt: null, color: 2 }] });
    });
    await page.waitForFunction(() => { const o = document.querySelector('.room-overlay'); return o && !o.hidden && o.querySelector('.room-thing[data-place="sofa"]'); }, null, { timeout: 30_000 });
    const r = await page.evaluate(() => ({
      group: document.querySelector('.room-overlay .room')?.dataset.group,
      sofa: document.querySelector('.room-overlay .room-thing[data-place="sofa"]')?.getAttribute('src'),
      pop: !!document.querySelector('.room-overlay .room-thing.pop'),
      title: document.querySelector('.room-overlay .room-title')?.textContent,
    }));
    check(r.group === 'СР5' && /thing-315-2\.webp$/.test(r.sofa ?? '') && r.pop, `комната на ТВ: ${JSON.stringify(r)}`);
    check((r.title ?? '').startsWith('СР5 · Йода'), `табличка комнаты: ${r.title}`);
    const blank = await page.evaluate(() => window.__roomBlank);
    check(blank === 0, `комната проявилась с незагруженными картинками: ${blank}`);
    await page.unroute(/\/assets\/room\//);
    // игрушки группы на ёлке комнаты не выходят за её рамку
    const toysOut = await page.evaluate(() => {
      const t = document.querySelector('.room-overlay .room-tree')?.getBoundingClientRect();
      return [...document.querySelectorAll('.room-overlay .room-toy')].filter((e) => {
        const b = e.getBoundingClientRect();
        return !t || b.left < t.left - 2 || b.right > t.right + 2 || b.top < t.top - 2 || b.bottom > t.bottom + 2;
      }).length;
    });
    check(toysOut === 0, `игрушек вне ёлки комнаты: ${toysOut}`);
    if (OUT) await page.screenshot({ path: `${OUT}/room-purchase.png` });
    await page.waitForFunction(() => document.querySelector('.room-overlay')?.hidden === true, null, { timeout: 30_000 });
    await settled(page);
  });

  await scenario('комната по нажатию на домик (02.12): открывается и закрывается нажатием или Esc; сцена закрывает её; во время сцены не открывается', SIZES[0], async ({ page, check }) => {
    await page.goto(`${base}?demo=middle`, { waitUntil: 'load' });
    await ready(page);
    await settled(page);
    // экранная точка двери домика: из координат площади через камеру и размер холста
    const door = (g) => page.evaluate(async (g) => {
      const L = await import('/src/square/layout.ts');
      const s = window.__square;
      const cam = s.cameras.main;
      const d = L.HOUSE_ANCHORS[g].door;
      const r = s.game.canvas.getBoundingClientRect();
      return { x: r.left + (d.x * L.K - cam.worldView.x) * cam.zoom * (r.width / s.scale.width), y: r.top + (d.y * L.K - cam.worldView.y) * cam.zoom * (r.height / s.scale.height) };
    }, g);
    const viewing = () => page.evaluate(() => {
      const o = document.querySelector('.room-overlay.viewing');
      return o && !o.hidden ? { group: o.querySelector('.room')?.dataset.group, title: o.querySelector('.room-title')?.textContent } : null;
    });
    const click = async (g) => { const p = await door(g); await page.mouse.click(p.x, p.y); };
    // левая треть таблички — рядом с карнизом соседа (у Льва это Скрудж)
    const plateLeft = (g) => page.evaluate((g) => {
      const s = window.__square;
      const cam = s.cameras.main;
      const b = s.kit.houses[g].plate.getBounds();
      const r = s.game.canvas.getBoundingClientRect();
      const wx = b.left + b.width * 0.15, wy = b.centerY;
      return { x: r.left + (wx - cam.worldView.x) * cam.zoom * (r.width / s.scale.width), y: r.top + (wy - cam.worldView.y) * cam.zoom * (r.height / s.scale.height) };
    }, g);
    const closed = () => page.waitForFunction(() => document.querySelector('.room-overlay')?.hidden === true, null, { timeout: 5000 });

    await click('СР3');
    await page.waitForFunction(() => document.querySelector('.room-overlay.viewing:not([hidden]) .room-thing'), null, { timeout: 8000 });
    await page.waitForTimeout(600);
    const v = await viewing();
    check(v?.group === 'СР3' && (v.title ?? '').startsWith('СР3 · Гринч'), `нажатие на домик Гринча: ${JSON.stringify(v)}`);
    if (OUT) await page.screenshot({ path: `${OUT}/room-click.png` });
    await page.mouse.click(30, 30);
    await closed();

    await click('СР5');
    await page.waitForFunction(() => document.querySelector('.room-overlay.viewing:not([hidden])'), null, { timeout: 8000 });
    check((await viewing())?.group === 'СР5', 'нажатие на домик Йоды');
    await page.keyboard.press('Escape');
    await closed();

    // табличка Льва слева — комната Льва, не Скруджа
    const pl = await plateLeft('СР1');
    await page.mouse.click(pl.x, pl.y);
    await page.waitForFunction(() => document.querySelector('.room-overlay.viewing:not([hidden])'), null, { timeout: 8000 });
    check((await viewing())?.group === 'СР1', `табличка Льва открыла: ${(await viewing())?.group}`);
    await page.keyboard.press('Escape');
    await closed();

    // двойное нажатие: комната открывается и остаётся открытой
    const dp = await door('СР2');
    await page.mouse.dblclick(dp.x, dp.y);
    await page.waitForTimeout(900);
    check((await viewing())?.group === 'СР2', 'двойное нажатие закрыло комнату');
    await page.keyboard.press('Escape');
    await closed();

    // пришла покупка, пока комната открыта: просмотр закрывается, сцена покупки играет
    await click('СР9');
    await page.waitForFunction(() => document.querySelector('.room-overlay.viewing:not([hidden])'), null, { timeout: 8000 });
    await page.evaluate(() => {
      const s = window.__square.prev.snapshot;
      const id = Math.max(...s.purchases.map((x) => x.id)) + 1;
      window.__push({ ...s, version: s.version + 1, purchases: [...s.purchases, { id, at: s.serverNow, date: s.serverNow.slice(0, 10), group: 'СР1', shop: 'cellar', item: 315, slot: null, employeeId: null, cancelledAt: null, color: 2 }] });
    });
    await page.waitForFunction(() => window.__square.director.playing()?.kind === 'purchase', null, { timeout: 10_000 });
    check(!(await page.evaluate(() => document.querySelector('.room-overlay.viewing'))), 'просмотр не закрылся, когда пришла сцена');
    // во время сцены нажатие на домик ничего не открывает
    await click('СР3');
    await page.waitForTimeout(400);
    check(!(await viewing()), 'во время сцены открылась комната по нажатию');
    await settled(page);
  });

  await scenario('свиточки (правка 01.12): на полной ёлке у каждой из 66 именных игрушек свиточек, лент с фамилиями нет', SIZES[0], async ({ page, check }) => {
    await page.goto(`${base}?demo=full`, { waitUntil: 'load' });
    await ready(page);
    await page.evaluate(() => {
      const s = window.__square.prev.snapshot;
      const ids = s.staff.map((e) => e.id);
      window.__push({ ...s, version: s.version + 1, purchases: s.purchases.map((p, i) => (p.shop === 'tree' ? { ...p, employeeId: ids[i % ids.length] } : p)) });
    });
    await page.waitForTimeout(1500);
    const r = await page.evaluate(() => {
      const sq = window.__square;
      const names = new Set(sq.prev.snapshot.staff.map((e) => e.name.split(' ')[0]));
      return { scrolls: sq.kit.tree.scrollCount, ribbons: sq.children.list.filter((o) => o.type === 'Text' && names.has(o.text)).length };
    });
    check(r.scrolls === 66, `свиточков на ёлке ${r.scrolls} из 66`);
    check(r.ribbons === 0, `лент с фамилиями на ёлке: ${r.ribbons}`);
    if (OUT) await page.screenshot({ path: `${OUT}/scrolls-full.png` });
  });

  await scenario('витрина Круэллы (волна 2а): до 18:00 видна; покупка игрушки дня доигрывает до «все дома», витрина пустеет; после 18:00 витрины нет', SIZES[0], async ({ page, check }) => {
    await page.goto(`${base}?demo=middle`, { waitUntil: 'load' });
    await ready(page);
    await settled(page);
    const show = await page.evaluate(() => ({ visible: window.__square.showcase.visible, item: window.__square.showcase.item }));
    check(show.visible && show.item >= 501 && show.item <= 508, `витрина: ${JSON.stringify(show)}`);
    if (OUT) await page.screenshot({ path: `${OUT}/showcase.png` });
    const id = await page.evaluate((item) => {
      const s = window.__square.prev.snapshot;
      const free = window.__square.prev.facts.tree.freeAll;
      const id = Math.max(...s.purchases.map((x) => x.id)) + 1;
      const today = s.serverNow.slice(0, 10);
      window.__push({ ...s, version: s.version + 1, purchases: [...s.purchases, { id, at: s.serverNow, date: today, group: 'СР5', shop: 'tree', item, slot: free[free.length - 1], employeeId: null, cancelledAt: null }] });
      return id;
    }, show.item);
    check(await page.evaluate(() => window.__square.busy), 'сцена игрушки дня не началась');
    // Круэлла сняла игрушку с витрины; тик часов посреди сцены не должен вернуть её на витрину
    await page.waitForFunction(() => !window.__square.showcase.visible, null, { timeout: 30_000 });
    await page.evaluate(() => window.__square.refresh());
    await page.waitForTimeout(800);
    const back = await page.evaluate(() => ({ busy: window.__square.busy, visible: window.__square.showcase.visible }));
    check(!back.busy || !back.visible, 'посреди сцены игрушка дня вернулась на витрину');
    await settled(page);
    check(await page.evaluate((n) => window.__square.kit.tree.isShown(n), id), 'игрушка дня не на ёлке');
    check(!(await page.evaluate(() => window.__square.showcase.visible)), 'после покупки витрина не опустела');
    await page.goto(`${base}?demo=middle`, { waitUntil: 'load' });
    await ready(page);
    await page.evaluate(() => {
      const s = window.__square.prev.snapshot;
      window.__push({ ...s, version: s.version + 1, serverNow: `${s.serverNow.slice(0, 10)}T18:01:00+03:00` });
    });
    await page.waitForTimeout(1500);
    check(!(await page.evaluate(() => window.__square.showcase.visible)), 'после 18:00 витрина видна');
  });

  // часовой показ (волна 2б): минуты показа ускорены через showSpeed — только в проверке
  const recordShow = (page) => page.evaluate(() => {
    window.__showLog = { kinds: [], rooms: [], shop: false, honor: false };
    setInterval(() => {
      const L = window.__showLog;
      const k = window.__square.director.playing()?.kind ?? null;
      if (L.kinds[L.kinds.length - 1] !== k) L.kinds.push(k);
      const room = document.querySelector('.room-overlay:not([hidden]) .room')?.dataset.group;
      if (room && L.rooms[L.rooms.length - 1] !== room) L.rooms.push(room);
      if (document.querySelector('.shop-panel:not([hidden])')) L.shop = true;
      if (document.querySelector('.honor:not([hidden])')) L.honor = true;
    }, 200);
  });
  const toHour = (page, hm) => page.evaluate((t) => {
    const s = window.__square.prev.snapshot;
    window.__square.showSpeed = 20;
    window.__push({ ...s, version: s.version + 1, serverNow: `${s.serverNow.slice(0, 10)}T${t}:00+03:00` });
  }, hm);

  await scenario('часовой показ (волна 2б): в час загрузки нет; в 11:00 — шесть комнат, лавка, облёт до общего плана, все дома; второй раз за час нет', SIZES[0], async ({ page, check }) => {
    await page.goto(`${base}?demo=middle`, { waitUntil: 'load' });
    await ready(page);
    await settled(page);
    check(!(await page.evaluate(() => window.__square.busy)), 'показ в час загрузки экрана');
    await recordShow(page);
    await toHour(page, '11:00');
    await page.waitForFunction(() => window.__square.director.playing()?.kind === 'show', null, { timeout: 40_000 });
    await page.waitForFunction(() => document.querySelector('.shop-panel:not([hidden])'), null, { timeout: 60_000 });
    if (OUT) await page.screenshot({ path: `${OUT}/show-shop.png` });
    await settled(page, 150_000);
    const log = await page.evaluate(() => window.__showLog);
    check(log.rooms.join(',') === 'СР1,СР2,СР3,СР5,СР6,СР9', `комнаты по очереди: ${log.rooms.join(',')}`);
    check(log.shop && log.honor, `лавка ${log.shop}, свиток облёта ${log.honor}`);
    await page.waitForTimeout(2500);
    const zoom = await page.evaluate(() => window.__square.cameras.main.zoom / window.__square.kit.rig.fit());
    check(Math.abs(zoom - 1) < 0.02, `после показа камера не на общем плане: ×${zoom.toFixed(3)}`);
    await page.evaluate(() => window.__square.refresh());
    check(!(await page.evaluate(() => window.__square.busy)), 'показ второй раз за час');
  });

  await scenario('платёжка во время часового показа ждёт его конца и играет после', SIZES[0], async ({ page, check }) => {
    await page.goto(`${base}?demo=middle`, { waitUntil: 'load' });
    await ready(page);
    await settled(page);
    await recordShow(page);
    await toHour(page, '12:00');
    await page.waitForFunction(() => document.querySelector('.room-overlay:not([hidden])'), null, { timeout: 40_000 });
    await page.evaluate(() => {
      const s = window.__square.prev.snapshot;
      const today = s.serverNow.slice(0, 10);
      const was = s.provisional.find((p) => p.date === today && p.group === 'СР2')?.count ?? 0;
      window.__push({ ...s, version: s.version + 1, lastPaymentAt: s.serverNow,
        provisional: [...s.provisional.filter((p) => !(p.date === today && p.group === 'СР2')), { date: today, group: 'СР2', count: was + 1 }] });
    });
    await page.waitForTimeout(800);
    check(await page.evaluate(() => window.__square.director.playing()?.kind === 'show'), 'платёжка прервала показ');
    await settled(page, 150_000);
    const kinds = await page.evaluate(() => window.__showLog.kinds.filter(Boolean));
    check(kinds.join(',') === 'show,payment', `сцены по порядку: ${kinds.join(',')}`);
  });

  await scenario('покупка во время часового показа: до своей сцены её нет в комнате; две покупки одного места играют по очереди, каждая своим цветом', SIZES[0], async ({ page, check }) => {
    await page.goto(`${base}?demo=middle`, { waitUntil: 'load' });
    await ready(page);
    await settled(page);
    await recordShow(page);
    await page.evaluate(() => {
      window.__sofa9 = [];
      setInterval(() => {
        const room = document.querySelector('.room-overlay:not([hidden]) .room');
        const k = window.__square.director.playing()?.kind ?? null;
        const src = room?.querySelector('.room-thing[data-place="sofa"]')?.getAttribute('src') ?? '';
        const e = room?.dataset.group === 'СР9' ? `${k}:${src.replace(/^.*\//, '')}` : '-';
        if (window.__sofa9[window.__sofa9.length - 1] !== e) window.__sofa9.push(e);
      }, 100);
    });
    await toHour(page, '13:00');
    await page.waitForFunction(() => document.querySelector('.room-overlay:not([hidden])'), null, { timeout: 40_000 });
    await page.evaluate(() => {
      const s = window.__square.prev.snapshot;
      const id = Math.max(...s.purchases.map((x) => x.id)) + 1;
      const p = (n, color) => ({ id: id + n, at: s.serverNow, date: s.serverNow.slice(0, 10), group: 'СР9', shop: 'cellar', item: 317, slot: null, employeeId: null, cancelledAt: null, color });
      window.__push({ ...s, version: s.version + 1, purchases: [...s.purchases, p(0, 3), p(1, 4)] });
    });
    await settled(page, 150_000);
    const kinds = await page.evaluate(() => window.__showLog.kinds.filter(Boolean));
    const sofa = await page.evaluate(() => window.__sofa9);
    check(kinds[0] === 'show' && kinds.slice(1).every((k) => k === 'purchase'), `сцены по порядку: ${kinds.join(',')}`);
    check(!sofa.some((e) => /^show:thing-317-[34]/.test(e)), `покупка видна в комнате во время показа: ${sofa.join(' ')}`);
    const pops = sofa.filter((e) => e.startsWith('purchase:'));
    check(pops.join(' ') === 'purchase:thing-317-3.webp purchase:thing-317-4.webp', `сцены покупок показали: ${pops.join(' ')}`);
  });

  await scenario('пульт показа (03.12): кнопка «Только комнаты» — шесть комнат без лавки и облёта; по расписанию с выключенными комнатами и лавкой — только облёт', SIZES[0], async ({ page, check }) => {
    await page.goto(`${base}?demo=middle`, { waitUntil: 'load' });
    await ready(page);
    await settled(page);
    await recordShow(page);
    await page.evaluate(() => {
      const s = window.__square.prev.snapshot;
      window.__square.showSpeed = 20;
      const id = Math.max(0, ...s.commands.map((c) => c.id)) + 1;
      window.__push({ ...s, version: s.version + 1, commands: [...s.commands, { id, at: s.serverNow, kind: 'showRooms', group: null }] });
    });
    await page.waitForFunction(() => window.__showLog.rooms.length > 0, null, { timeout: 30_000 });
    await settled(page, 150_000);
    let log = await page.evaluate(() => window.__showLog);
    check(log.rooms.join(',') === 'СР1,СР2,СР3,СР5,СР6,СР9' && !log.shop && !log.honor, `кнопка «Только комнаты»: ${JSON.stringify(log)}`);

    await recordShow(page);
    await page.evaluate(() => {
      const s = window.__square.prev.snapshot;
      const show = { on: true, rooms: false, shop: false, tour: true, from: 10, to: 18, roomSec: 58, shopSec: 58 };
      window.__push({ ...s, version: s.version + 1, show, serverNow: `${s.serverNow.slice(0, 10)}T13:00:00+03:00` });
    });
    await page.waitForFunction(() => window.__showLog.honor, null, { timeout: 60_000 });
    await settled(page, 150_000);
    log = await page.evaluate(() => window.__showLog);
    check(log.rooms.length === 0 && !log.shop && log.honor, `только облёт: ${JSON.stringify(log)}`);
  });

  await scenario('лёгкий режим: кнопка видна после движения мыши, запоминается; площадь вдвое меньше, 160 снежинок, без следов', SIZES[1], async ({ page, check }) => {
    await page.goto(`${base}?demo=middle`, { waitUntil: 'load' });
    await ready(page);
    const opacity = () => page.evaluate(() => getComputedStyle(document.querySelector('.light-toggle')).opacity);
    check(await opacity() === '0', 'кнопка видна без движения мыши (на ТВ её быть не должно)');
    await page.mouse.move(300, 500);
    await page.mouse.move(330, 520);
    await page.waitForTimeout(400);
    check(await opacity() === '1', 'кнопка не появилась после движения мыши');
    await Promise.all([page.waitForNavigation({ waitUntil: 'load' }), page.click('.light-toggle')]);
    await ready(page);
    await page.waitForTimeout(15_000);
    const r = await page.evaluate(() => ({
      low: window.__square.feed.low, stored: localStorage.getItem('squareLight'),
      plaza: window.__square.textures.get('plaza').source[0].width,
      flakes: window.__square.children.list.filter((o) => o.texture?.key === 'flake').length,
      prints: window.__square.children.list.filter((o) => o.texture?.key === 'print').length,
    }));
    check(r.low && r.stored === '1', `режим не включился или не запомнился: ${JSON.stringify(r)}`);
    check(r.plaza === 1672, `площадь не половинная: ${r.plaza}`);
    check(r.flakes <= 170 && r.prints === 0, `снег ${r.flakes}, следов ${r.prints}`);
    await page.evaluate(() => localStorage.removeItem('squareLight'));
  });

  await scenario('перезагрузка посреди сцены (мок, настоящий Code.gs): игрушка на месте, сцена не повторяется', SIZES[1], async ({ page, check }) => {
    const mock = await startMockBackend({ port: 0, demo: 'middle' });
    try {
      const post = async (body) => (await fetch(mock.url, { method: 'POST', headers: { 'content-type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) })).json();
      await page.goto(`${base}?backend=${encodeURIComponent(mock.url)}&pollMs=1000#k=${MOCK_SCREEN_KEY}`, { waitUntil: 'load' });
      await ready(page);
      await settled(page);
      const free = await page.evaluate(() => window.__square.prev.facts.tree.free[0]);
      const tier = free <= 20 ? 1 : free <= 36 ? 2 : free <= 49 ? 3 : free <= 59 ? 4 : 5;
      check((await post({ action: 'grant', pin: MOCK_ADMIN_PIN, group: 'СР9', kind: 'coins', delta: 40, reason: 'проверка экрана', ref: 'render-grant' })).ok, 'выдача на моке');
      const bought = await post({ action: 'buy', group: 'СР9', groupPin: mock.groupPins['СР9'], shop: 'tree', item: (tier - 1) * 6 + 1, slot: free, ref: 'render-buy' });
      check(bought.ok, `покупка на моке: ${bought.error}`);
      await page.waitForFunction(() => window.__square.busy, null, { timeout: 15_000 });
      await page.waitForTimeout(2500);
      await page.reload({ waitUntil: 'load' });
      await ready(page);
      await page.waitForTimeout(1500);
      check(await page.evaluate((n) => window.__square.kit.tree.isShown(n), bought.id), 'после перезагрузки игрушки нет');
      check(!(await page.evaluate(() => window.__square.busy)), 'после перезагрузки сцена повторилась');
    } finally {
      await mock.close();
    }
  });

  // финал ёлки: проверки церемонии идут с ускорением времени площади (только демо и предпросмотр)
  await scenario('площадь: ?speed=8 — команда «финал» идёт впятеро быстрее', { width: 1280, height: 720 }, async ({ page, check }) => {
    const run = async (q) => {
      await page.goto(`${base}?demo=finale${q}`, { waitUntil: 'load' });
      await ready(page);
      await settled(page);
      return page.evaluate(() => new Promise((done) => {
        const s = window.__square.prev.snapshot;
        const t0 = performance.now();
        window.__push({ ...s, commands: [...s.commands, { id: 9001, at: s.serverNow, kind: 'finale', group: null }] });
        const tick = () => (window.__square.busy || performance.now() - t0 < 300 ? requestAnimationFrame(tick) : done(performance.now() - t0));
        requestAnimationFrame(tick);
      }));
    };
    const slow = await run('');
    const fast = await run('&speed=8');
    check(slow > 6000 && fast < slow / 5, `сцена финала: обычная ${Math.round(slow)} мс, при speed=8 — ${Math.round(fast)} мс`);
  });

  /** Запросы страницы не к этому же сайту (сервер игры, чужие адреса); data: и blob: — не запросы в сеть. */
  const foreign = (page) => {
    const list = [];
    const origin = new URL(base).origin;
    page.on('request', (r) => { const u = r.url(); if (!u.startsWith(origin) && !u.startsWith('data:') && !u.startsWith('blob:')) list.push(u); });
    return list;
  };

  await scenario('предпросмотр финала: окно из страницы-родителя — финал с черновиком фразы, без сервера', { width: 1280, height: 720 }, async ({ page, check }) => {
    await page.goto(`${base}?demo=late`, { waitUntil: 'load' });
    await ready(page);
    const [popup] = await Promise.all([
      page.context().waitForEvent('page'),
      page.evaluate(() => {
        window.__finalePreview = { snapshot: window.__square.prev.snapshot, cutoff: '2026-12-18', phrase: 'Черновик: спасибо!' };
        window.open('?preview=finale&speed=8', 'finale-preview');
      }),
    ]);
    const outside = foreign(popup);
    popup.on('pageerror', (e) => check(false, `окно: pageerror ${e.message}`));
    await popup.waitForLoadState('load');
    await popup.waitForFunction(() => window.__square?.prev?.snapshot.finale?.cutoff === '2026-12-18', null, { timeout: 30_000 });
    check(await popup.evaluate(() => window.__square.prev.snapshot.finaleText) === 'Черновик: спасибо!', 'в окне не черновик фразы');
    await popup.waitForFunction(() => window.__square.busy, null, { timeout: 10_000 });
    check(await popup.locator('[data-preview-bar]').isVisible(), 'нет полосы предпросмотра с кнопками');
    check(outside.length === 0, `запросы мимо сайта: ${outside.slice(0, 3).join(', ')}`);
  });

  // ── церемония финала (спека финала, раздел 5): всё — при ?speed=8 ──
  /**
   * Записывать шаги церемонии (`data-finale-act`) по кадрам: [шаг, время мс]; и надписи церемонии: какие были видны
   * целиком в окне (`seen`), какие показаны (`.on`), но за краем окна (`outside`).
   */
  const recordActs = (page, speed = 8) => page.evaluate((speed) => {
    const r = { acts: [], seen: {}, outside: [], texts: new Set(), grinch: new Set(), gaps: [] };
    // «без пустых секунд» (спека 14.2): отпечаток всего, что движется, кроме снега; салют и сияние — движение
    let sig = '';
    // игровые часы площади (`time.now` — без ускорения, × speed): на ×8 браузер не успевает, настенные часы врут
    const clock = () => window.__square.time.now * speed;
    let since = clock();
    let from = '';
    const motion = () => {
      const sq = window.__square;
      const fig = (s) => [Math.round(s.x), Math.round(s.y), s.frame.name, s.angle.toFixed(1), s.scaleX.toFixed(3), s.scaleY.toFixed(3), s.flipX, s.visible].join(',');
      const cam = sq.cameras.main;
      return [
        ...Object.values(sq.kit.mascots).map((m) => `${fig(m.sprite)},${Math.round(m.lift)}`),
        ...[...sq.kit.people.figs.values()].map((f) => fig(f.sprite)),
        `${Math.round(cam.scrollX)},${Math.round(cam.scrollY)},${cam.zoom.toFixed(3)}`,
        sq.kit.sky.active ? String(performance.now()) : '',
        ...[...document.querySelectorAll('.fin-title.on, .fin-panel.on, .fin-plate.on, .fin-diploma.on, .fin-phrase.on, .fin-bubble.on')].map((e) => e.textContent),
        document.querySelector('.fin-greet-fig')?.style.transform ?? '',
      ].join('|');
    };
    window.__acts = r;
    const tick = () => {
      const a = document.body.dataset.finaleAct ?? '';
      if (r.acts.at(-1)?.[0] !== a) r.acts.push([a, clock()]);
      const now = clock();
      const m = motion();
      if (m !== sig || !a || a === 'picture') {
        // промежуток принадлежит шагу, в котором начался
        const gap = now - since;
        if (from && from !== 'picture' && gap > 2500) r.gaps.push(`${from}:${Math.round(gap)}`);
        sig = m;
        since = now;
        from = a;
      }
      if (a === 'grinch') r.grinch.add(String(window.__square.kit.mascots['СР3'].sprite.frame.name));
      for (const e of document.querySelectorAll('.fin-title.on, .fin-panel.on, .fin-plate.on, .fin-diploma.on, .fin-phrase.on, .fin-credits.on')) {
        const b = e.getBoundingClientRect();
        const cls = e.classList[0];
        if (b.height > 0 && b.top >= 0 && b.left >= 0 && b.bottom <= innerHeight && b.right <= innerWidth) { r.seen[cls] = true; r.texts.add(`${a}|${e.textContent}`); }
        else if (!r.outside.includes(`${cls}@${a}`)) r.outside.push(`${cls}@${a}`);
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, speed);
  const acts = (page) => page.evaluate(() => window.__acts.acts.map((a) => a[0]).filter(Boolean));
  const pushFinale = (page, extra = {}) => page.evaluate((extra) => {
    const s = window.__square.prev.snapshot;
    window.__push({ ...s, version: s.version + 1, finale: { cutoff: s.paymentsImportedThrough ?? '2026-12-23', at: s.serverNow }, ...extra });
  }, extra);
  const ORDER = 'night,branch,best,grinch,nominations,star,people,bow,picture';
  const pictureOk = (page) => page.evaluate(() => {
    const sq = window.__square;
    const phrase = document.querySelector('[data-finale-phrase]');
    return { act: document.body.dataset.finaleAct, people: sq.kit.people.visible, phrase: phrase?.classList.contains('on') ? phrase.textContent : null, rest: sq.settledForChecks };
  });

  await scenario('церемония: семь шагов по порядку и финальная картина, ≈ 3 мин', { width: 1280, height: 720 }, async ({ page, check }) => {
    await page.goto(`${base}?demo=late&speed=8`, { waitUntil: 'load' });
    await ready(page);
    await settled(page);
    await recordActs(page);
    await pushFinale(page);
    await page.waitForFunction(() => document.body.dataset.finaleAct === 'picture', null, { timeout: 90_000 });
    check((await acts(page)).join(',') === ORDER, `шаги: ${(await acts(page)).join(',')}`);
    const ms = await page.evaluate(() => { const a = window.__acts.acts.filter((x) => x[0]); return a.at(-1)[1] - a[0][1]; });
    console.log(`  длина церемонии ≈ ${Math.round(ms / 1000)} с`);
    // на ×8 браузер отстаёт, и игровые часы завышают длину (на ТВ 19.12: 2 мин 25 с при ≈ 200 с здесь) — граница с запасом;
    // настоящую длину меряет запись в реальной скорости
    check(ms >= 150_000 && ms <= 300_000, `длина церемонии ≈ ${Math.round(ms / 1000)} с на ×8 (нужно 150–300)`);
    const hud = await page.evaluate(() => ({ seen: Object.keys(window.__acts.seen).sort().join(','), outside: window.__acts.outside }));
    for (const cls of ['fin-title', 'fin-panel', 'fin-plate', 'fin-diploma', 'fin-phrase']) check(hud.seen.includes(cls), `надпись ${cls} ни разу не видна в окне`);
    check(hud.outside.length === 0, `надписи за краем окна: ${hud.outside.join(', ')}`);
    // звезда (спека 14.4): кто надевает и почему, потом — общая победа; Гринч без грусти (14.3)
    const texts = await page.evaluate(() => [...window.__acts.texts]);
    check(texts.some((t) => t.startsWith('star|Звезду надева') && t.includes('плана')), 'на шаге звезды нет плашки «Звезду надевает … процент плана»');
    check(texts.some((t) => t.startsWith('star|') && t.includes('общая победа')), 'на шаге звезды нет плашки «общая победа»');
    const gaps = await page.evaluate(() => window.__acts.gaps);
    check(gaps.length === 0, `пустые промежутки дольше 2,5 с (шаг:мс игрового времени): ${gaps.join(', ')}`);
    const grinch = await page.evaluate(() => [...window.__acts.grinch]);
    check(grinch.length > 0 && !grinch.includes('11'), `Гринч грустит (кадр sorry = 11) или не записан: ${grinch.join(',')}`);
    await page.waitForTimeout(1500);
    const p = await pictureOk(page);
    check(p.people && p.phrase?.startsWith('Спасибо вам за этот год!'), `картина: люди ${p.people}, фраза ${p.phrase}`);
  });

  await scenario('малыши групп (спека 15.2): из домиков по числу сотрудников, болеют, на салюте стоят, повтор и отмена; звезда не пропадает от новых данных', { width: 1280, height: 720 }, async ({ page, check }) => {
    await page.goto(`${base}?demo=late&speed=8`, { waitUntil: 'load' });
    await ready(page);
    await settled(page);
    check(await page.evaluate(() => window.__square.kit.kids.list.length === 0 && !window.__square.textures.exists('kids')), 'до финала малыши или их лист уже есть');
    await page.evaluate(() => {
      const sq = window.__square;
      const r = { maxDoors: 0, cheered: new Set(), salute: { frames: 0, moved: 0 }, starLost: [], glide: 0, prints: 0 };
      window.__kids = r;
      let salute = null;
      const tick = () => {
        const act = document.body.dataset.finaleAct ?? '';
        const { kids, tree, sky } = sq.kit;
        r.maxDoors = Math.max(r.maxDoors, kids.doors.openNow.length);
        for (const k of kids.list) if (k.act && k.lift > 0) r.cheered.add(`${act}:${k.group}`);
        // первые полсекунды салюта малыши ещё опускаются на снег
        if (act === 'star' && sky.active && tree.starOn) {
          const now = kids.list.map((k) => `${Math.round(k.x)},${Math.round(k.y - k.lift)},${k.pose}`).join('|');
          if (salute !== null) { r.salute.frames++; if (now !== salute) r.salute.moved++; }
          salute = now;
        }
        if (['people', 'bow'].includes(act) && !tree.starOn) r.starLost.push(act);
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    await pushFinale(page);
    for (const act of ['people', 'bow']) {
      await page.waitForFunction((a) => document.body.dataset.finaleAct === a, act, { timeout: 90_000 });
      // новые данные посреди церемонии: звезду уже надели — она остаётся
      await page.evaluate(() => { const s = window.__square.prev.snapshot; window.__push({ ...s, version: s.version + 1 }); });
    }
    await page.waitForFunction(() => document.body.dataset.finaleAct === 'picture', null, { timeout: 90_000 });
    const state = () => page.evaluate(() => {
      const sq = window.__square;
      const { kids } = sq.kit;
      const by = {};
      for (const k of kids.list) if (k.out) by[k.group] = (by[k.group] ?? 0) + 1;
      const staff = {};
      for (const e of sq.prev.snapshot.staff) staff[e.group] = (staff[e.group] ?? 0) + 1;
      const doors = sq.textures.getTextureKeys().filter((k) => k.startsWith('door-')).length;
      const sprites = sq.children.list.filter((o) => o.texture?.key === 'kids');
      return { by, staff, doors, sprites: sprites.length, shown: sprites.filter((s) => s.visible).length, opened: kids.doors.opened };
    });
    const same = (a, b) => JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort());
    let s = await state();
    const all = Object.values(s.staff).reduce((a, b) => a + b, 0);
    check(same(s.by, s.staff), `малышей ${JSON.stringify(s.by)}, сотрудников ${JSON.stringify(s.staff)}`);
    check(s.sprites === all && s.shown === all, `фигур малышей ${s.sprites}, видно ${s.shown}, нужно ${all}`);
    check(s.opened === 6 && s.doors === 0, `двери: открывались ${s.opened}, осталось картинок ${s.doors}`);
    const r = await page.evaluate(() => ({ ...window.__kids, cheered: [...window.__kids.cheered] }));
    check(r.maxDoors >= 3, `открытых дверей сразу: ${r.maxDoors}`);
    for (const g of ['СР1', 'СР2', 'СР3', 'СР5', 'СР6', 'СР9']) check(r.cheered.includes(`best:${g}`), `малыши ${g} не болели за своего лучшего`);
    check(r.salute.frames > 20 && r.salute.moved <= 2, `на салюте малыши двигались: ${r.salute.moved} из ${r.salute.frames} кадров`);
    check(r.starLost.length <= 2, `звезда пропадала с ёлки: ${r.starLost.length} кадров (${[...new Set(r.starLost)].join(', ')})`);
    // повтор с пульта — снова из домиков, без двойников; отмена посреди выхода — никого и двери закрыты
    await page.evaluate(() => {
      const snap = window.__square.prev.snapshot;
      window.__push({ ...snap, version: snap.version + 1, commands: [...snap.commands, { id: 9200, at: snap.serverNow, kind: 'finale', group: null }] });
    });
    await page.waitForFunction(() => window.__square.kit.kids.doors.openNow.length > 0, null, { timeout: 30_000 });
    s = await state();
    check(s.sprites === all, `повтор: фигур малышей ${s.sprites}, нужно ${all}`);
    await page.evaluate(() => { const snap = window.__square.prev.snapshot; window.__push({ ...snap, version: snap.version + 1, finale: null }); });
    await page.waitForTimeout(2500);
    s = await state();
    check(s.sprites === 0 && s.doors === 0 && !Object.keys(s.by).length, `после отмены: ${JSON.stringify(s)}`);
  });

  // поздравление генерального директора (спека 16): после гирлянд, до салюта; слой страницы поверх площади
  const recordGreeting = (page) => page.evaluate(() => {
    const r = { steps: [], texts: new Set(), files: new Set(), early: 0, plate: 0, noStar: 0, cover: 0, cut: 0, outside: 0, after: 0, frames: 0, salute: false, font: 99, top: 9999 };
    window.__greet = r;
    const box = (e) => e.getBoundingClientRect();
    // непрозрачна ли картинка в точке окна
    const small = new Map();
    const solid = (img, p) => {
      if (!small.has(img.src)) {
        const c = Object.assign(document.createElement('canvas'), { width: 260, height: 200 });
        const g = c.getContext('2d', { willReadFrequently: true });
        g.drawImage(img, 0, 0, 260, 200);
        small.set(img.src, g.getImageData(0, 0, 260, 200).data);
      }
      const b = box(img);
      const x = Math.floor((p.x - b.left) / b.width * 260);
      const y = Math.floor((p.y - b.top) / b.height * 200);
      return x >= 0 && y >= 0 && x < 260 && y < 200 && small.get(img.src)[(y * 260 + x) * 4 + 3] > 20;
    };
    const tick = () => {
      const sq = window.__square;
      const step = document.body.dataset.greeting ?? '';
      if (r.steps.at(-1) !== step) r.steps.push(step);
      if (sq.kit.sky.active && document.body.dataset.finaleAct === 'star') r.salute = true;
      const layer = document.querySelector('.fin-greet');
      const fig = document.querySelector('.fin-greet-fig');
      const bubble = document.querySelector('.fin-bubble');
      const shown = layer && getComputedStyle(layer).visibility === 'visible';
      if (step) {
        r.frames++;
        if (sq.kit.sky.active) r.early++;
        if (!sq.kit.tree.starOn) r.noStar++;
        if (document.querySelector('.fin-plate.on')) r.plate++;
        const pic = [...fig.querySelectorAll('img')].find((i) => getComputedStyle(i).opacity !== '0');
        r.files.add(pic.src.split('/').at(-1));
        // звезда и середина ёлки не закрыты
        const cam = sq.cameras.main;
        const c = sq.game.canvas.getBoundingClientRect();
        const k = c.width / sq.scale.width;
        const p = sq.kit.tree.starPoint;
        const star = { x: c.left + (p.x - cam.worldView.x) * cam.zoom * k, y: c.top + (p.y - cam.worldView.y) * cam.zoom * k };
        for (const down of [0, 0.15, 0.3, 0.45]) if (solid(pic, { x: star.x, y: star.y + down * innerHeight })) r.cover++;
        // ровный низ картинки не показывается над краем экрана
        const pb = box(pic);
        const foot = { x: pb.left + pb.width / 2, y: box(layer).bottom - 2 };
        if (foot.y > pb.top + pb.height / 2 && !solid(pic, foot)) r.cut++;
        if (step === 'say') {
          r.texts.add(bubble.textContent);
          const b = box(bubble);
          const f = box(fig);
          r.top = Math.min(r.top, f.top);
          r.font = Math.min(r.font, parseFloat(getComputedStyle(bubble).fontSize));
          if (b.left < 0 || b.top < 0 || b.right > innerWidth || b.bottom > f.top + f.height * 0.12) r.outside++;
          if (star.x > b.left - 20 && star.x < b.right + 20) r.cover++;
        }
      } else if (shown) r.after++;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  const greeting = (page) => page.evaluate(() => { const r = window.__greet; return { ...r, texts: [...r.texts], files: [...r.files], steps: r.steps.filter(Boolean).join(',') }; });

  for (const [size, text] of [[{ width: 1366, height: 768 }, 'Поздравляю всех с общим большим делом и с наступающим Новым годом! Вы сильная команда, мы вместе прошли длинный декабрь. Отдохните как следует и до встречи!!!'], [{ width: 1920, height: 1080 }, null]]) {
    await scenario(`генеральный директор перед салютом, ${size.width}×${size.height}: ${text ? 'длинная своя фраза, худи' : 'фраза и наряд по умолчанию'}`, size, async ({ page, check }) => {
      await page.goto(`${base}?demo=late&speed=4`, { waitUntil: 'load' });
      await ready(page);
      await settled(page);
      await recordGreeting(page);
      await pushFinale(page, { finaleDirector: text ? { text, look: 2 } : null });
      await page.waitForFunction(() => document.body.dataset.greeting === 'say', null, { timeout: 90_000 });
      await page.waitForTimeout(500);
      if (OUT) await page.screenshot({ path: `${OUT}/greeting-${size.width}.png` });
      await page.waitForFunction(() => window.__greet.salute, null, { timeout: 20_000 });
      await page.waitForTimeout(300);
      const r = await greeting(page);
      const look = text ? 2 : 1;
      check(r.steps === 'peek,rise,say,cheer,leave', `шаги: ${r.steps}`);
      check(r.texts.join('|') === (text ?? 'Поздравляю с выполнением плана, ребята!\nВы большие молодцы!'), `в облачке: ${r.texts.join('|')}`);
      check(r.files.sort().join(',') === `director-${look}-cheer.webp,director-${look}-wave.webp`, `картинки: ${r.files.join(',')}`);
      check(r.early === 0, `салют начался при нём: ${r.early} кадров`);
      check(r.noStar === 0, `звезды ещё нет: ${r.noStar} кадров`);
      check(r.plate === 0, `плашка поверх него: ${r.plate} кадров`);
      check(r.outside === 0, `облачко за краем окна или на лице: ${r.outside} кадров`);
      check(r.cover === 0, `закрыта звезда или середина ёлки: ${r.cover} кадров`);
      check(r.cut === 0, `виден срез низа картинки: ${r.cut} кадров`);
      check(r.top > size.height * 0.18 && r.top < size.height * 0.28, `верх холста фигуры на ${Math.round(r.top)} px из ${size.height}`);
      check(r.font >= 16, `шрифт облачка ${r.font} px`);
      check(r.after === 0, `остался на экране после ухода: ${r.after} кадров`);
      check(await page.evaluate(() => document.querySelector('.fin-plate.on')?.textContent.includes('общая победа') ?? false), 'на салюте нет плашки «общая победа»');
    });
  }

  await scenario('генеральный директор: отмена финала посреди фразы — исчез и не вернулся; повтор — снова выходит', { width: 1366, height: 768 }, async ({ page, check }) => {
    await page.goto(`${base}?demo=late&speed=4`, { waitUntil: 'load' });
    await ready(page);
    await settled(page);
    await pushFinale(page);
    await page.waitForFunction(() => document.body.dataset.greeting === 'say', null, { timeout: 90_000 });
    await page.evaluate(() => { const s = window.__square.prev.snapshot; window.__push({ ...s, version: s.version + 1, finale: null }); });
    await page.waitForTimeout(300);
    const seen = () => page.evaluate(() => [document.body.dataset.greeting ?? '', getComputedStyle(document.querySelector('.fin-greet')).visibility, String(document.querySelector('.fin-bubble').classList.contains('on'))].join('|'));
    for (let i = 0; i < 10; i++) {
      check(await seen() === '|hidden|false', `после отмены: ${await seen()}`);
      await page.waitForTimeout(250);
    }
    await settled(page, 60_000);
    await recordGreeting(page);
    await pushFinale(page);
    await page.waitForFunction(() => window.__greet.salute, null, { timeout: 90_000 });
    check((await greeting(page)).steps === 'peek,rise,say,cheer,leave', `второй раз: ${(await greeting(page)).steps}`);
  });

  await scenario('генеральный директор: картинка не пришла — фраза плашкой, церемония идёт до картины', { width: 1366, height: 768 }, async ({ page, check }) => {
    await page.route(/\/director-\d-\w+\.webp/, (route) => route.abort());
    await page.goto(`${base}?demo=late&speed=8`, { waitUntil: 'load' });
    await ready(page);
    await settled(page);
    await recordActs(page);
    await recordGreeting(page);
    await pushFinale(page);
    await page.waitForFunction(() => document.body.dataset.finaleAct === 'picture', null, { timeout: 90_000 });
    const texts = await page.evaluate(() => [...window.__acts.texts]);
    check(texts.includes('star|Поздравляю с выполнением плана, ребята!\nВы большие молодцы!'), 'нет плашки с фразой');
    check((await greeting(page)).steps === '', `пустая фигура: ${(await greeting(page)).steps}`);
    check((await acts(page)).join(',') === ORDER, `шаги: ${(await acts(page)).join(',')}`);
  }, /ERR_FAILED/);

  // 30.12 листы финала качаются с сайта в тот миг, когда церемония началась; у проверок сервер свой, картинки приходят мгновенно
  await scenario('малыши на плохой сети: листы финала опоздали — появятся на своих местах; листа нет совсем — церемония идёт без них, потом догрузится', { width: 1366, height: 768 }, async ({ page, check }) => {
    for (const lost of [false, true]) {
      const tag = lost ? 'лист не пришёл' : 'листы опоздали';
      let asked = 0;
      await page.route(/\/assets\/finale\/.*\.webp/, async (route) => {
        if (lost && /kids/.test(route.request().url())) { asked++; await route.abort(); return; }
        if (!lost) await new Promise((r) => setTimeout(r, 5000));
        await route.continue().catch(() => {});
      });
      await page.goto(`${base}?demo=late&speed=8`, { waitUntil: 'load' });
      await ready(page);
      await settled(page);
      await page.evaluate(() => {
        const sq = window.__square;
        const r = { missing: 0, early: 0, maxDoors: 0, shownAt: null };
        window.__net = r;
        const tick = () => {
          const list = sq.children.list;
          if (list.some((o) => o.texture?.key === '__MISSING')) r.missing++;
          const n = list.filter((o) => o.texture?.key === 'kids').length;
          if (n && !r.shownAt) r.shownAt = document.body.dataset.finaleAct;
          if (!n && sq.kit.kids.visible) r.early++;
          r.maxDoors = Math.max(r.maxDoors, sq.kit.kids.doors.openNow.length);
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
      await pushFinale(page);
      const end = await page.waitForFunction(() => document.body.dataset.finaleAct === 'picture', null, { timeout: 90_000 }).then(() => true, () => false);
      check(end, `${tag}: церемония не дошла до картины`);
      const state = () => page.evaluate(() => {
        const sq = window.__square;
        const sprites = sq.children.list.filter((o) => o.texture?.key === 'kids');
        return { ...window.__net, staff: sq.prev.snapshot.staff.length, sprites: sprites.length, shown: sprites.filter((s) => s.visible).length, doors: sq.textures.getTextureKeys().filter((k) => k.startsWith('door-')).length, off: sq.kit.kids.list.filter((k) => !k.path.length && !sq.kit.kids.inArea(k)).length };
      });
      let s = await state();
      check(s.missing === 0, `${tag}: квадраты вместо картинок ${s.missing} кадров`);
      check(s.maxDoors >= 3 && s.doors === 0, `${tag}: двери открывались ${s.maxDoors}, осталось картинок ${s.doors}`);
      check(s.early > 0, `${tag}: сценарий не поймал малышей без листа`);
      if (lost) {
        check(asked > 0 && s.sprites === 0, `${tag}: запросов листа ${asked}, фигур ${s.sprites}`);
        await page.unroute(/\/assets\/finale\/.*\.webp/);
        await page.evaluate(() => { const snap = window.__square.prev.snapshot; window.__push({ ...snap, version: snap.version + 1 }); });
        await page.waitForFunction(() => window.__square.children.list.some((o) => o.texture?.key === 'kids'), null, { timeout: 15_000 }).catch(() => {});
        s = await state();
      } else await page.unroute(/\/assets\/finale\/.*\.webp/);
      check(s.sprites === s.staff && s.shown === s.staff && s.off === 0, `${tag}: фигур ${s.sprites}, видно ${s.shown}, нужно ${s.staff}, не на площади ${s.off}`);
      console.log(`  ${tag}: малыши видны с шага «${s.shownAt}»`);
    }
  }, /ERR_FAILED|Failed to process file/);

  await scenario('малыши на обычной сети: листы пришли через две секунды — двери ждут, никто не выбегает невидимым', { width: 1366, height: 768 }, async ({ page, check }) => {
    // ×4: задержка 0,5 с — это 2 с церемонии
    await page.route(/\/assets\/finale\/.*\.webp/, async (route) => { await new Promise((r) => setTimeout(r, 500)); await route.continue().catch(() => {}); });
    await page.goto(`${base}?demo=late&speed=4`, { waitUntil: 'load' });
    await ready(page);
    await settled(page);
    await page.evaluate(() => {
      const r = { doors: 0, unseen: 0 };
      window.__net = r;
      const tick = () => {
        const { kids } = window.__square.kit;
        const figures = window.__square.children.list.filter((o) => o.texture?.key === 'kids').length;
        if (kids.doors.openNow.length && !figures) r.doors++;
        if (kids.visible && !figures) r.unseen++;
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    await pushFinale(page);
    await page.waitForFunction(() => window.__square.kit.kids.doors.opened === 6 && window.__square.kit.kids.doors.openNow.length === 0, null, { timeout: 30_000 });
    const r = await page.evaluate(() => ({ ...window.__net }));
    check(r.doors === 0 && r.unseen === 0, `двери открыты без малышей ${r.doors} кадров, малыши бежали невидимыми ${r.unseen} кадров`);
  });

  await scenario('малыши после перезагрузки ТВ: сразу на площади, двери закрыты, живут праздником; уволенный пропадает; лёгкий режим', { width: 1366, height: 768 }, async ({ page, check }) => {
    for (const q of ['', '&quality=low']) {
      await page.goto(`${base}?demo=finale&speed=8${q}`, { waitUntil: 'load' });
      await ready(page);
      await page.waitForFunction(() => window.__square.kit.kids.visible && window.__square.children.list.some((o) => o.texture?.key === 'kids'), null, { timeout: 20_000 });
      const r = await page.evaluate(async () => {
        const sq = window.__square;
        const { kids } = sq.kit;
        const n = kids.list.length;
        const bad = new Set();
        const t0 = performance.now();
        while (performance.now() - t0 < 8000) {
          for (const k of kids.list) {
            // добежал — стоит на брусчатке: не в ёлке, не поверх людей, не на строке авторов
            if (!k.path.length && !kids.inArea(k)) bad.add(`${k.group} ${Math.round(k.x)},${Math.round(k.y)}`);
          }
          await new Promise((ok) => requestAnimationFrame(ok));
        }
        return { n, staff: sq.prev.snapshot.staff.length, opened: kids.doors.opened, stats: { ...kids.stats }, bad: [...bad].slice(0, 5) };
      });
      check(r.n === r.staff, `${q || 'обычный'}: малышей ${r.n}, сотрудников ${r.staff}`);
      check(r.opened === 0, `${q || 'обычный'}: после перезагрузки двери открывались`);
      check(r.stats.roam > 0 && r.stats.snowball > 0 && r.stats.wave > 0, `${q || 'обычный'}: малыши стоят без дела: ${JSON.stringify(r.stats)}`);
      check(r.bad.length === 0, `${q || 'обычный'}: малыш не на площади: ${r.bad.join('; ')}`);
      if (q) continue;
      await page.evaluate(() => {
        const s = window.__square.prev.snapshot;
        window.__push({ ...s, version: s.version + 1, staff: s.staff.map((e, i) => (i ? e : { ...e, fireDate: '2026-12-02' })) });
      });
      await page.waitForTimeout(500);
      const n = await page.evaluate(() => window.__square.kit.kids.list.length);
      check(n === r.staff - 1, `уволили одного: малышей ${n}, нужно ${r.staff - 1}`);
    }
  });

  await scenario('финальная картина: перезагрузка — сразу картина, церемония сама не играет; смена дня и 31.12 — картина та же', { width: 1280, height: 720 }, async ({ page, check }) => {
    await page.goto(`${base}?demo=finale&speed=8`, { waitUntil: 'load' });
    await ready(page);
    await recordActs(page);
    await page.waitForFunction(() => document.body.dataset.finaleAct === 'picture' && window.__square.settledForChecks, null, { timeout: 20_000 });
    await page.waitForTimeout(10_000);
    check((await acts(page)).join(',') === 'picture', `после перезагрузки шаги: ${(await acts(page)).join(',')}`);
    let p = await pictureOk(page);
    check(p.people && p.phrase && p.rest, `картина: ${JSON.stringify(p)}`);
    await page.evaluate(() => { const s = window.__square.prev.snapshot; window.__push({ ...s, version: s.version + 1, serverNow: '2026-12-31T10:00:00+03:00' }); });
    await page.waitForTimeout(15_000);
    p = await pictureOk(page);
    check(p.act === 'picture' && p.people && p.phrase, `после смены дня: ${JSON.stringify(p)}`);
    // праздник идёт: маскоты на площади праздника, не дома и не на катке
    const away = await page.evaluate(() => Object.values(window.__square.kit.mascots).filter((m) => m.atHome || !window.__square.party.inArea({ x: m.x, y: m.y })).map((m) => m.group));
    check(away.length === 0, `после смены дня маскоты ушли с площади праздника (каток, гости, домой): ${away.join(', ')}`);
    check(await page.evaluate(() => document.querySelector('.state')?.hidden !== false), 'поверх картины надпись состояния');
  });

  await scenario('праздник после финала (спека 14.6): разговоры, снежки, догонялки; все на площади; фраза видна; без поклона после перезагрузки', { width: 1280, height: 720 }, async ({ page, check }) => {
    await page.goto(`${base}?demo=finale&speed=8`, { waitUntil: 'load' });
    await ready(page);
    await recordActs(page);
    await page.waitForFunction(() => document.body.dataset.finaleAct === 'picture', null, { timeout: 20_000 });
    // объекты сцены: постоянные (без следов и снежной пыли погоды — они гаснут сами) и мимолётные праздника (облачка, снежки)
    await page.evaluate(() => {
      window.__census = () => {
        let keep = 0;
        let fleeting = 0;
        for (const o of window.__square.children.list) {
          const key = o.texture?.key;
          if (o.type === 'Arc' || (o.type === 'Text' && o.style?.backgroundColor === '#fff6e2') || (o.type === 'Triangle' && o.fillColor === 0xfff6e2)) fleeting++;
          else if (!['print', 'flake', 'spark'].includes(key)) keep++;
        }
        return { keep, fleeting };
      };
    });
    // 120 с игрового времени: где каждый из тринадцати, облачка, снежки
    const r = await page.evaluate(async () => {
      const sq = window.__square;
      const bad = new Set();
      let bubbles = 0;
      let least = Infinity;
      const t0 = performance.now();
      while (performance.now() - t0 < 15_000) {
        for (const m of Object.values(sq.kit.mascots)) if (!sq.party.inArea({ x: m.x, y: m.y })) bad.add(m.group);
        for (const id of ['training', 'organizer', 'lead', 'sales', 'product', 'trainer', 'recruiter']) if (!sq.party.inArea(sq.kit.people.at(id))) bad.add(id);
        bubbles = Math.max(bubbles, sq.children.list.filter((o) => o.type === 'Text' && o.style?.backgroundColor === '#fff6e2').length);
        const c = window.__census();
        least = Math.min(least, c.fleeting);
        await new Promise((ok) => requestAnimationFrame(ok));
      }
      return { bad: [...bad], stats: { ...sq.party.stats }, bubbles, fleeting: least, keep: window.__census().keep };
    });
    check(r.stats.talk >= 1 && r.stats.snowballs >= 1 && r.stats.chase >= 1, `за 2 мин: ${JSON.stringify(r.stats)}`);
    check(r.bubbles >= 1, 'ни одного облачка благодарности');
    check(r.bad.length === 0, `ушли с площади праздника: ${r.bad.join(', ')}`);
    check((await acts(page)).join(',') === 'picture', `после перезагрузки шаги: ${(await acts(page)).join(',')}`);
    const p = await pictureOk(page);
    check(p.people && p.phrase?.startsWith('Спасибо вам за этот год!'), `картина: ${JSON.stringify(p)}`);
    // ещё 2 мин: постоянных объектов столько же, облачка и снежки убираются (наименьшее их число не растёт)
    const later = await page.evaluate(async () => {
      let least = Infinity;
      const t0 = performance.now();
      while (performance.now() - t0 < 15_000) { least = Math.min(least, window.__census().fleeting); await new Promise((ok) => requestAnimationFrame(ok)); }
      return { fleeting: least, keep: window.__census().keep };
    });
    check(later.keep <= r.keep + 2, `постоянных объектов на сцене: было ${r.keep}, стало ${later.keep}`);
    check(later.fleeting <= r.fleeting + 2, `облачка и снежки копятся: наименьшее было ${r.fleeting}, стало ${later.fleeting}`);
  });

  await scenario('финальная картина: звезда в кадре, фраза не закрывает звезду и вывеску; «Герои дня» после финала не выезжают', { width: 1280, height: 720 }, async ({ page, check }) => {
    for (const [w, h, q] of [[1280, 720, ''], [1920, 1080, ''], [1366, 768, '&quality=low']]) {
      await page.setViewportSize({ width: w, height: h });
      await page.goto(`${base}?demo=finale&speed=8${q}`, { waitUntil: 'load' });
      await ready(page);
      await page.waitForFunction(() => document.body.dataset.finaleAct === 'picture', null, { timeout: 20_000 });
      await page.waitForTimeout(2500);
      const r = await page.evaluate(() => {
        const sq = window.__square;
        const star = sq.toScreen(sq.kit.tree.starPoint);
        const box = (sel) => { const b = document.querySelector(sel).getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; };
        sq.showScroll();
        return { star, phrase: box('[data-finale-phrase]'), sign: box('.sign'), scroll: document.querySelector('.scroll')?.hidden !== false };
      });
      const near = (b, p, m) => p.x > b.l - m && p.x < b.r + m && p.y > b.t - m && p.y < b.b + m;
      const cross = (a, b) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
      const tag = `${w}×${h}${q}`;
      check(r.star.x > 40 && r.star.x < w - 40 && r.star.y > 40 && r.star.y < h - 40, `${tag}: звезда вне кадра (${Math.round(r.star.x)}, ${Math.round(r.star.y)})`);
      check(!near(r.phrase, r.star, 40), `${tag}: фраза закрывает звезду (звезда ${Math.round(r.star.x)},${Math.round(r.star.y)}; фраза ${JSON.stringify(r.phrase)})`);
      check(!cross(r.phrase, r.sign), `${tag}: фраза налезает на вывеску`);
      check(r.scroll, `${tag}: после финала выехал свиток «Герои дня»`);
    }
  });

  await scenario('образы людей (спека 14.11): до финала листы финала не грузятся; по умолчанию первые; выбор из снимка меняет наряд на месте', { width: 1280, height: 720 }, async ({ page, check }) => {
    // до финала — ни одного листа финала в видеопамяти
    await page.goto(`${base}?demo=late&speed=8`, { waitUntil: 'load' });
    await ready(page);
    await page.waitForTimeout(1500);
    const loaded = () => page.evaluate(() => window.__square.textures.getTextureKeys().filter((k) => k.startsWith('people-') && !k.startsWith('people-stub-') || k === 'lead-extra' || k.startsWith('mascot-extra-')).sort().join(','));
    check(await loaded() === '', `до финала загружены: ${await loaded()}`);
    await page.goto(`${base}?demo=finale&speed=8`, { waitUntil: 'load' });
    await ready(page);
    await page.waitForFunction(() => document.body.dataset.finaleAct === 'picture', null, { timeout: 20_000 });
    const keys = () => page.evaluate(() => ['organizer', 'sales', 'product'].map((id) => window.__square.kit.people.sprite(id).texture.key).join(','));
    await page.waitForFunction(() => ['organizer', 'sales', 'product'].every((id) => window.__square.kit.people.sprite(id).texture.key === `people-${id}-1`), null, { timeout: 10_000 }).catch(() => {});
    check(await keys() === 'people-organizer-1,people-sales-1,people-product-1', `по умолчанию: ${await keys()}`);
    // грузятся только выбранные образы
    check(!(await loaded()).includes('-2'), `загружены невыбранные образы: ${await loaded()}`);
    await page.evaluate(() => { const s = window.__square.prev.snapshot; window.__push({ ...s, version: s.version + 1, finaleLook: { organizer: 2, sales: 2, product: 1 } }); });
    await page.waitForFunction(() => window.__square.kit.people.sprite('sales').texture.key === 'people-sales-2', null, { timeout: 10_000 }).catch(() => {});
    check(await keys() === 'people-organizer-2,people-sales-2,people-product-1', `после выбора: ${await keys()}`);
  });

  await scenario('звук финала (спека 9): по умолчанию выключен — ни звука, ни запросов музыки; «Звук» включает и запоминается; в церемонии — три отрывка, строка авторов', { width: 1280, height: 720 }, async ({ page, check }) => {
    const music = [];
    page.on('request', (r) => { if (r.url().includes('/finale/music/')) music.push(r.url().split('/').pop()); });
    await page.goto(`${base}?demo=late&speed=8`, { waitUntil: 'load' });
    await ready(page);
    await settled(page);
    await pushFinale(page);
    await page.waitForFunction(() => document.body.dataset.finaleAct === 'picture', null, { timeout: 90_000 });
    check(await page.evaluate(() => window.__finaleAudio?.created === false), 'звук выключен, а AudioContext создан');
    check(music.length === 0, `звук выключен, а музыка качается: ${music.join(', ')}`);
    const credits = await page.evaluate(() => document.querySelector('.fin-credits.on')?.textContent ?? '');
    check(credits.includes('Kevin MacLeod') && credits.includes('CC BY 3.0'), `строка авторов: «${credits}»`);
    // «Звук»: на ТВ кнопки не видно, пока не подвинут мышь; нажатие включает, выбор помнится
    check(await page.evaluate(() => getComputedStyle(document.querySelector('.sound-toggle')).opacity === '0'), 'кнопка «Звук» видна без мыши');
    await page.mouse.move(300, 600);
    await page.mouse.move(320, 610);
    await page.click('.sound-toggle');
    check(await page.evaluate(() => localStorage.getItem('squareSound') === '1' && document.querySelector('.sound-toggle').dataset.sound === 'on'), 'выбор «Звук» не запомнился');
    // после перезагрузки звук включён сам; церемония качает три отрывка
    await page.goto(`${base}?demo=late&speed=8`, { waitUntil: 'load' });
    await ready(page);
    await settled(page);
    check(await page.evaluate(() => document.querySelector('.sound-toggle').dataset.sound === 'on'), 'после перезагрузки звук выключен');
    await pushFinale(page);
    await page.waitForFunction(() => document.body.dataset.finaleAct === 'picture', null, { timeout: 90_000 });
    await page.waitForTimeout(1500);
    const got = [...new Set(music)].sort().join(',');
    check(got === 'sugarplum.mp3,trepak.mp3,waltz.mp3', `во время церемонии скачаны: ${got}`);
    await page.evaluate(() => localStorage.removeItem('squareSound'));
  });

  await scenario('финальная картина: фраза 220 знаков с переносами и разметкой — текстом, до семи строк, целиком в окне', { width: 1280, height: 720 }, async ({ page, check }) => {
    const text = `Спасибо <b>всем</b> & "каждому"!\n${'Отличный год. '.repeat(9).trim()}\nДо встречи!\nЛишняя строка`.slice(0, 220);
    for (const [w, h, q] of [[1280, 720, ''], [1920, 1080, ''], [1366, 768, '&quality=low']]) {
      await page.setViewportSize({ width: w, height: h });
      await page.goto(`${base}?demo=finale&speed=8${q}`, { waitUntil: 'load' });
      await ready(page);
      await page.evaluate((t) => { const s = window.__square.prev.snapshot; window.__push({ ...s, version: s.version + 1, finaleText: t }); }, text);
      await page.waitForTimeout(1200);
      const r = await page.evaluate(() => {
        const e = document.querySelector('[data-finale-phrase]');
        const b = e.getBoundingClientRect();
        const lh = parseFloat(getComputedStyle(e).lineHeight);
        const pad = parseFloat(getComputedStyle(e).paddingTop) + parseFloat(getComputedStyle(e).paddingBottom);
        return { box: [b.left, b.top, b.right, b.bottom].map(Math.round), text: e.textContent, html: e.innerHTML.includes("<b>"), lines: Math.round((b.height - pad) / lh), inside: b.left >= 0 && b.top >= 0 && b.right <= innerWidth && b.bottom <= innerHeight };
      });
      check(r.text.includes('<b>всем</b>') && !r.html, `${w}×${h}${q}: фраза не текстом`);
      check(r.lines <= 7, `${w}×${h}${q}: строк ${r.lines}`);
      check(r.inside, `${w}×${h}${q}: фраза за краем окна ${JSON.stringify(r.box)}`);
    }
  });

  await scenario('финал отменили: люди и фраза убраны, маскоты домой, Круэлла у прилавка', { width: 1280, height: 720 }, async ({ page, check }) => {
    await page.goto(`${base}?demo=finale&speed=8`, { waitUntil: 'load' });
    await ready(page);
    await page.waitForFunction(() => document.body.dataset.finaleAct === 'picture', null, { timeout: 20_000 });
    await page.evaluate(() => { const s = window.__square.prev.snapshot; window.__push({ ...s, version: s.version + 1, finale: null }); });
    await settled(page);
    const p = await pictureOk(page);
    check(!p.people && p.phrase === null && !p.act, `после отмены: ${JSON.stringify(p)}`);
    check(await page.evaluate(() => Object.values(window.__square.kit.mascots).every((m) => m.atHome)), 'маскоты не дома');
  });

  await scenario('церемония: платёжка посреди — шаги не прерываются; «Повторить церемонию» из картины — снова все шаги', { width: 1280, height: 720 }, async ({ page, check }) => {
    await page.goto(`${base}?demo=late&speed=8`, { waitUntil: 'load' });
    await ready(page);
    await settled(page);
    await recordActs(page);
    await pushFinale(page);
    await page.waitForFunction(() => document.body.dataset.finaleAct === 'best', null, { timeout: 30_000 });
    await page.evaluate(() => {
      const s = window.__square.prev.snapshot;
      const day = s.serverNow.slice(0, 10);
      window.__push({ ...s, version: s.version + 1, provisional: [...s.provisional.filter((p) => !(p.date === day && p.group === 'СР5')), { date: day, group: 'СР5', count: 99 }] });
    });
    await page.waitForFunction(() => document.body.dataset.finaleAct === 'picture', null, { timeout: 90_000 });
    check((await acts(page)).join(',') === ORDER, `шаги с платёжкой: ${(await acts(page)).join(',')}`);
    await settled(page, 60_000);
    await recordActs(page);
    await page.evaluate(() => {
      const s = window.__square.prev.snapshot;
      window.__push({ ...s, version: s.version + 1, commands: [...s.commands, { id: 9100, at: s.serverNow, kind: 'finale', group: null }] });
    });
    await page.waitForFunction(() => window.__acts.acts.length > 2 && document.body.dataset.finaleAct === 'picture', null, { timeout: 90_000 });
    // запись и команда — два вызова: кадр между ними успевает записать «picture» до команды — это не шаг повтора
    const replay = (await acts(page)).join(',').replace(/^picture,/, '');
    check(replay === ORDER, `повтор: ${replay}`);
  });

  await scenario('предпросмотр финала: прямая ссылка без админки — надпись, ни одного запроса к серверу', { width: 1280, height: 720 }, async ({ page, check }) => {
    const outside = foreign(page);
    await page.goto(`${base}?preview=finale`, { waitUntil: 'load' });
    await page.waitForSelector('[data-preview-missing]', { timeout: 15_000 });
    check((await page.textContent('[data-preview-missing]')).includes('Откройте предпросмотр из админки'), 'не та надпись');
    await page.waitForTimeout(1500);
    check(outside.length === 0, `запросы мимо сайта: ${outside.slice(0, 3).join(', ')}`);
  });
} finally {
  await browser.close();
  await server.close();
}

if (failures.length) {
  console.error(`\nПровалов: ${failures.length}`);
  for (const f of failures) console.error(`  ${f}`);
  process.exit(1);
}
console.log('\ncheck:render — всё зелёное');
