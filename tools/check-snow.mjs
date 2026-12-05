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

await browser.close();
await server.close();
if (failures.length) {
  console.log(`\nПровалы (${failures.length}):`);
  for (const f of failures) console.log(`  ✗ ${f}`);
  process.exit(1);
}
console.log('\nСтраница руководства: всё в порядке');
