// Страница руководства «Снегурочки»: node tools/check-snow.mjs (OUT=папка — снимки).
// Мок «middle» на настоящем Code.gs: поляна ровно в один экран, «Итоги недели» поверх, ✕ закрывает, без ключа — подсказка.
import { existsSync, mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { MOCK_ADMIN_PIN, MOCK_SCREEN_KEY, startMockBackend } from './mock-backend.mjs';

const browserPath = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].find((p) => p && existsSync(p));
const OUT = process.env.OUT;
if (OUT) mkdirSync(OUT, { recursive: true });
const failures = [];

const server = await createServer({ logLevel: 'error', server: { port: 0 } });
await server.listen();
const { port } = server.httpServer.address();
const base = `http://localhost:${port}/`;
const browser = await chromium.launch({ executablePath: browserPath });
const { formatRub } = await server.ssrLoadModule('/src/engine/format.ts');
const { gladeWeek, weekKop } = await server.ssrLoadModule('/src/engine/snow.ts');
const flat = (t) => (t ?? '').replace(/\s+/g, ' ').trim();

async function scenario(name, fn, tolerate = null, mockOpts = {}) {
  if (process.env.ONLY && !new RegExp(process.env.ONLY).test(name)) return; // ONLY=часть имени — только эти сценарии
  const mock = await startMockBackend({ port: 0, demo: 'middle', ...mockOpts });
  const contexts = [];
  const fail = (message) => failures.push(`${name}: ${message}`);
  const check = (ok, message) => { if (!ok) fail(message); };
  const open = async (viewport, hash = `#k=${MOCK_SCREEN_KEY}`, query = '', blockBackend = null) => {
    const context = await browser.newContext({ viewport });
    contexts.push(context);
    const page = await context.newPage();
    page.on('console', (m) => { if (m.type() === 'error' && !(tolerate && tolerate.test(m.text()))) fail(`console: ${m.text()}`); });
    page.on('pageerror', (e) => fail(`pageerror: ${e.message}`));
    page.on('response', (r) => { if (r.status() >= 400 && !(tolerate && tolerate.test(String(r.status())))) fail(`HTTP ${r.status()}: ${r.url()}`); });
    if (blockBackend) await page.route(`${mock.url}**`, blockBackend);
    await page.goto(`${base}snegurochki.html?backend=${encodeURIComponent(mock.url)}${query}${hash}`);
    return page;
  };
  try {
    await fn({ mock, check, open });
  } catch (e) {
    fail(`сценарий прервался: ${e.message.split('\n')[0]}`);
  } finally {
    for (const c of contexts) await c.close();
    await mock.close();
  }
  console.log(`${failures.some((f) => f.startsWith(`${name}:`)) ? '✗' : '✓'} ${name}`);
}

for (const [tag, viewport] of [['ноутбук', { width: 1366, height: 768 }], ['ТВ', { width: 1920, height: 1080 }]]) {
  await scenario(`страница руководства (${tag}): один экран, итоги поверх`, async ({ mock, check, open }) => {
    const page = await open(viewport);
    await page.waitForSelector('[data-lead-glade] canvas', { timeout: 30000 });
    await page.waitForFunction(() => /СР1:/.test(document.querySelector('[data-lead-glade]')?.dataset.numbers ?? ''), null, { timeout: 30000 });
    const fits = await page.evaluate(() => [document.documentElement.scrollHeight <= innerHeight, document.documentElement.scrollWidth <= innerWidth]);
    check(fits[0] && fits[1], `не в один экран: ${JSON.stringify(fits)}`);
    await page.click('[data-results-open]');
    await page.waitForSelector('[data-results]:not([hidden])', { timeout: 5000 });
    const rows = await page.locator('[data-results] tbody tr').count();
    check(rows === 6, `строк в итогах: ${rows}`);
    const s = await (await fetch(`${mock.url}?k=${encodeURIComponent(MOCK_SCREEN_KEY)}`)).json();
    const { week } = gladeWeek(s.serverNow.slice(0, 10), s.snow?.closed ?? {});
    const fact = flat(await page.textContent('[data-results] tr[data-group="СР1"] [data-col="fact"]'));
    check(fact === flat(formatRub(weekKop(s.money ?? [], 'СР1', week.n))), `факт СР1: ${fact}`);
    check(flat(await page.textContent('[data-results]')).includes('Сейчас впереди:'), 'нет строки «Сейчас впереди»');
    const after = await page.evaluate(() => [document.documentElement.scrollHeight <= innerHeight, document.documentElement.scrollWidth <= innerWidth]);
    check(after[0] && after[1], `итоги удлинили страницу: ${JSON.stringify(after)}`);
    if (OUT) await page.screenshot({ path: `${OUT}/snow-lead-${tag}-итоги.png` });
    await page.click('[data-results-close]');
    check(await page.locator('[data-results]').isHidden(), '✕ не закрыл итоги');
    if (OUT) await page.screenshot({ path: `${OUT}/snow-lead-${tag}.png` });
  });
}

await scenario('страница руководства без ключа — подсказка', async ({ check, open }) => {
  const page = await open({ width: 1366, height: 768 }, '');
  await page.waitForSelector('[data-no-key]', { timeout: 10000 });
  check(flat(await page.textContent('[data-no-key]')) === 'Откройте ссылку из админки (вкладка «Снегурочки»)', `подсказка: ${await page.textContent('[data-no-key]')}`);
});

await scenario('страница руководства: ссылка устарела — так и написано, ключ забыт', async ({ check, open }) => {
  const page = await open({ width: 1366, height: 768 }, '#k=old-key-0000');
  await page.waitForSelector('[data-lead-note]', { timeout: 30000 });
  check(flat(await page.textContent('[data-lead-note]')) === 'Ссылка устарела — возьмите новую в админке (вкладка «Снегурочки»)', `текст: ${await page.textContent('[data-lead-note]')}`);
  check(await page.evaluate(() => localStorage.getItem('squareKey')) === null, 'старый ключ остался в браузере');
}, /401|403|key/i);

await scenario('страница руководства: нет связи — последние данные и пометка', async ({ mock, check, open }) => {
  const page = await open({ width: 1366, height: 768 }, `#k=${MOCK_SCREEN_KEY}`, '&pollMs=500');
  await page.waitForFunction(() => /СР1:/.test(document.querySelector('[data-lead-glade]')?.dataset.numbers ?? ''), null, { timeout: 30000 });
  await mock.close();
  await page.waitForSelector('[data-lead-offline]:not([hidden])', { timeout: 30000 });
  check(flat(await page.textContent('[data-lead-offline]')) === 'Нет связи с сервером — на экране последние данные', `пометка: ${await page.textContent('[data-lead-offline]')}`);
}, /Failed to load resource|net::ERR|Failed to fetch/i);

await scenario('страница руководства: итоги до первого снимка — «Загружаем…» и ✕', async ({ check, open }) => {
  const page = await open({ width: 1366, height: 768 }, `#k=${MOCK_SCREEN_KEY}`, '', (route) => route.abort());
  await page.click('[data-results-open]');
  check(flat(await page.textContent('[data-results]')).includes('Загружаем…'), `панель: ${await page.textContent('[data-results]')}`);
  check(await page.locator('[data-results-close]').count() === 1, 'нет ✕');
}, /Failed to load resource|net::ERR|Failed to fetch/i);

await scenario('страница руководства: финал подведённой недели при открытии — один раз; «Повторить финал»', async ({ mock, check, open }) => {
  mock.backend.advance(Date.parse('2026-12-14T10:00:00+03:00') - mock.backend.now());
  const closed = mock.backend.post({ action: 'closeWeek', pin: MOCK_ADMIN_PIN, week: '1' });
  check(closed.ok, `closeWeek: ${JSON.stringify(closed)}`);
  const final = (page) => page.evaluate(() => document.querySelector('[data-lead-glade]')?.dataset.final ?? '');
  const waitFinal = (page, s, timeout = 30000) => page.waitForFunction((x) => (document.querySelector('[data-lead-glade]')?.dataset.final ?? '') === x, s, { timeout });
  const page = await open({ width: 1920, height: 1080 });
  await waitFinal(page, 'award');
  check(flat(await page.textContent('.lead-title')) === 'Итоги недели 1', `заголовок: ${await page.textContent('.lead-title')}`);
  await page.waitForTimeout(1500);
  if (OUT) await page.screenshot({ path: `${OUT}/snow-lead-финал-награждение.png` });
  await waitFinal(page, 'phew', 15000);
  await page.waitForTimeout(1600);
  if (OUT) await page.screenshot({ path: `${OUT}/snow-lead-финал-фух.png` });
  await waitFinal(page, '', 15000);
  check(flat(await page.textContent('.lead-title')) === 'Неделя 2 · 14.12–20.12', `после финала: ${await page.textContent('.lead-title')}`);
  await page.click('[data-results-open]');
  await page.click('[data-week-tab="1"]');
  const text = flat(await page.textContent('[data-results]'));
  check(/Победител(ь|и): СР\d/.test(text), `итоги недели 1: ${text}`);
  await page.click('[data-final-replay]');
  check(await page.locator('[data-results]').isHidden(), '«Повторить финал» не закрыл итоги');
  await waitFinal(page, 'award', 10000);
  await waitFinal(page, '', 20000);
  await page.reload();
  await page.waitForFunction(() => /СР1:/.test(document.querySelector('[data-lead-glade]')?.dataset.numbers ?? ''), null, { timeout: 30000 });
  await page.waitForTimeout(2500);
  check(await final(page) === '', 'после перезагрузки финал снова');
}, null, { realClock: false });

// ── часть 4а: крупные планы по порядку прихода, финал без очереди, звук и авторы музыки ──
const leadData = (page) => page.evaluate(() => {
  const d = document.querySelector('[data-lead-glade]')?.dataset ?? {};
  return { closeup: d.closeup ?? '', queue: d.queue ?? '', falling: d.falling ?? '', zoom: d.zoom ?? '' };
});
/** Платёжка группы прямо на моке (как будто её РГ внёс у себя). */
function pay(mock, group, kop) {
  const r = mock.backend.post({ action: 'addPayment', group, groupPin: mock.groupPins[group], delta: 1, amount: kop, ref: `check-snow-${group}-${Date.now()}-${Math.random()}` });
  if (!r.ok) throw new Error(`addPayment ${group}: ${JSON.stringify(r)}`);
}
/** Запоминает в странице порядок крупных планов. */
const recordCloseups = (page) => page.evaluate(() => {
  const seen = [];
  window.__seen = seen;
  const tick = () => {
    const c = document.querySelector('[data-lead-glade]')?.dataset.closeup ?? '';
    if (seen.at(-1) !== c) seen.push(c);
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
});
const waitLead = (page, fn, arg, timeout) => page.waitForFunction(fn, arg, { timeout }).then(() => true, () => false);

await scenario('страница руководства: крупные планы по порядку прихода', async ({ mock, check, open }) => {
  const page = await open({ width: 1920, height: 1080 }, `#k=${MOCK_SCREEN_KEY}`, '&pollMs=1000');
  await page.waitForFunction(() => /СР1:/.test(document.querySelector('[data-lead-glade]')?.dataset.numbers ?? '') && document.querySelector('[data-lead-glade]')?.dataset.zoom === '1.00', null, { timeout: 30000 });
  await recordCloseups(page);
  pay(mock, 'СР5', 20_000_000);
  await waitLead(page, () => document.querySelector('[data-lead-glade]')?.dataset.closeup === 'СР5', null, 10000);
  pay(mock, 'СР9', 20_000_000);
  await waitLead(page, () => document.querySelector('[data-lead-glade]')?.dataset.queue === 'СР9', null, 5000);
  pay(mock, 'СР2', 20_000_000);
  await waitLead(page, () => document.querySelector('[data-lead-glade]')?.dataset.queue === 'СР9,СР2', null, 5000);
  check((await leadData(page)).queue === 'СР9,СР2', `очередь по приходу: ${JSON.stringify(await leadData(page))}`);
  await waitLead(page, () => window.__seen.includes('СР2'), null, 60000);
  const seen = (await page.evaluate(() => window.__seen)).filter(Boolean).join(',');
  check(seen === 'СР5,СР9,СР2', `порядок крупных планов: ${seen}`);
});

await scenario('страница руководства: финал без очереди, после — общий план; платёжка во время финала — крупный план после него', async ({ mock, check, open }) => {
  mock.backend.advance(Date.parse('2026-12-14T10:00:00+03:00') - mock.backend.now());
  const closed = mock.backend.post({ action: 'closeWeek', pin: MOCK_ADMIN_PIN, week: '1' });
  check(closed.ok, `closeWeek: ${JSON.stringify(closed)}`);
  // рубли недели 2 до открытия: после финала им есть что падать с нуля
  pay(mock, 'СР5', 20_000_000);
  pay(mock, 'СР2', 20_000_000);
  const page = await open({ width: 1920, height: 1080 }, `#k=${MOCK_SCREEN_KEY}`, '&pollMs=1000');
  await page.waitForFunction(() => document.querySelector('[data-lead-glade]')?.dataset.final === 'award', null, { timeout: 30000 });
  await page.evaluate(() => {
    const r = { duringFinal: new Set(), after: [] };
    window.__fin = r;
    const tick = () => {
      const d = document.querySelector('[data-lead-glade]')?.dataset ?? {};
      if (d.final) r.duringFinal.add(d.closeup ?? '');
      else r.after.push({ closeup: d.closeup ?? '', falling: d.falling ?? '' });
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  pay(mock, 'СР9', 20_000_000);
  await page.waitForFunction(() => (document.querySelector('[data-lead-glade]')?.dataset.final ?? '') === '', null, { timeout: 30000 });
  await waitLead(page, () => window.__fin.after.some((a) => a.closeup === 'СР9'), null, 30000);
  const r = await page.evaluate(() => ({ during: [...window.__fin.duringFinal], after: window.__fin.after }));
  check(r.during.length === 1 && r.during[0] === '', `во время финала крупный план: ${r.during.join(', ')}`);
  const first = r.after.find((a) => a.falling) ?? null;
  check(first !== null && first.closeup === '', `после финала падение: ${JSON.stringify(first)}`);
  const shot = r.after.find((a) => a.closeup === 'СР9') ?? null;
  check(shot !== null, 'платёжка во время финала не показана крупным планом после него');
  // свой мешок СР9 просвечивает с первого кадра крупного плана (08.12) — общего падения других групп быть не должно
  const others = shot === null ? [] : shot.falling.split(',').filter((g) => g && g !== 'СР9');
  check(others.length === 0, `крупный план начался посреди общего падения: ${JSON.stringify(shot)}`);
}, null, { realClock: false });

for (const [tag, viewport] of [['ноутбук', { width: 1366, height: 768 }], ['ТВ', { width: 1920, height: 1080 }]]) {
  await scenario(`страница руководства (${tag}): кнопка звука справа вверху, строка авторов внизу, один экран`, async ({ check, open }) => {
    const page = await open(viewport);
    await page.waitForFunction(() => /СР1:/.test(document.querySelector('[data-lead-glade]')?.dataset.numbers ?? ''), null, { timeout: 30000 });
    const r = await page.evaluate(() => {
      const rect = (sel) => { const e = document.querySelector(sel); if (!e) return null; const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; };
      return {
        btn: rect('[data-sound]'), sound: document.querySelector('[data-sound]')?.dataset.sound ?? null,
        results: rect('[data-results-open]'), title: rect('.lead-title'), credits: rect('.lead-credits'),
        text: document.querySelector('.lead-credits')?.textContent ?? '', W: innerWidth, H: innerHeight,
        fits: document.documentElement.scrollHeight <= innerHeight && document.documentElement.scrollWidth <= innerWidth,
        created: window.__snowAudio?.created ?? null,
      };
    });
    const over = (a, b) => a && b && a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
    check(r.btn && r.btn.r >= r.W - 40 && r.btn.t <= 40, `кнопка звука: ${JSON.stringify(r.btn)}`);
    check(r.sound === 'off' && r.created === false, `звук по умолчанию: ${r.sound}, движок ${r.created}`);
    check(!over(r.btn, r.title) && !over(r.btn, r.results), `кнопка звука наезжает: ${JSON.stringify({ btn: r.btn, title: r.title, results: r.results })}`);
    check(r.credits && r.credits.b <= r.H && r.credits.b >= r.H - 60, `строка авторов: ${JSON.stringify(r.credits)}`);
    check(r.text.includes('Kevin MacLeod') && r.text.includes('CC BY 3.0'), `текст авторов: «${r.text}»`);
    check(r.fits, 'не в один экран');
    if (OUT) await page.screenshot({ path: `${OUT}/snow-lead-${tag}-звук.png` });
  });
}

// ── часть 4б: реплики на странице руководства ──
const { LINES } = await server.ssrLoadModule('/src/snow/lines/lines.ts');
/** Записывает в странице сказанные реплики («группа:id») по порядку. */
const recordLines = (page) => page.evaluate(() => {
  const said = [];
  window.__said = said;
  const tick = () => {
    const l = document.querySelector('[data-lead-glade]')?.dataset.line ?? '';
    if (l && said.at(-1) !== l) said.push(l);
    if (!l && said.length && said.at(-1) !== '') said.push('');
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
});
const saidLines = async (page) => (await page.evaluate(() => window.__said)).filter(Boolean).map((s) => ({ g: s.split(':')[0], id: Number(s.split(':')[1]) }));

await scenario('страница руководства: диалог дня один раз; перезагрузка не повторяет; реплик «своя» нет', async ({ mock, check, open }) => {
  const page = await open({ width: 1920, height: 1080 }, `#k=${MOCK_SCREEN_KEY}`, '&pollMs=1000');
  await page.waitForFunction(() => /СР1:/.test(document.querySelector('[data-lead-glade]')?.dataset.numbers ?? ''), null, { timeout: 30000 });
  await recordLines(page);
  const got = await waitLead(page, () => window.__said.some(Boolean), null, 15000);
  check(got, 'при открытии страницы диалога дня нет');
  if (OUT && got) await page.waitForTimeout(600).then(() => page.screenshot({ path: `${OUT}/snow-lead-диалог-дня.png` }));
  await page.waitForTimeout(12500);
  const dialog = await saidLines(page);
  const openers = new Set(LINES.filter((l) => l.triggers.includes('greet') && l.role !== 'reply').map((l) => l.id));
  const replies = new Set(LINES.filter((l) => l.triggers.includes('greet') && l.role !== 'opener').map((l) => l.id));
  check(dialog.length >= 2 && dialog.length <= 3 && openers.has(dialog[0]?.id) && dialog.slice(1).every((l) => replies.has(l.id))
    && new Set(dialog.map((l) => l.g)).size === dialog.length, `диалог дня: ${JSON.stringify(dialog)}`);
  for (const [g, kop] of [['СР5', 20_000_000], ['СР9', 20_000_000], ['СР2', 20_000_000]]) {
    pay(mock, g, kop);
    await waitLead(page, (x) => document.querySelector('[data-lead-glade]')?.dataset.closeup === x, g, 30000);
    await waitLead(page, () => document.querySelector('[data-lead-glade]')?.dataset.closeup === '', null, 30000);
  }
  const all = await saidLines(page);
  check(all.length > dialog.length, `за три крупных плана ни одной реплики: ${JSON.stringify(all)}`);
  check(!all.some((l) => l.id === 14 || l.id === 15), `на странице руководства реплика «своя»: ${JSON.stringify(all)}`);
  await page.reload();
  await page.waitForFunction(() => /СР1:/.test(document.querySelector('[data-lead-glade]')?.dataset.numbers ?? ''), null, { timeout: 30000 });
  await recordLines(page);
  await page.waitForTimeout(6000);
  const again = await saidLines(page);
  check(again.length === 0, `после перезагрузки снова реплики: ${JSON.stringify(again)}`);
});

await browser.close();
await server.close();
if (failures.length) {
  console.log(`\nПровалы (${failures.length}):`);
  for (const f of failures) console.log(`  ✗ ${f}`);
  process.exit(1);
}
console.log('\nСтраница руководства: всё в порядке');
