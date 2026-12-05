// Проверка собранного сайта так, как его увидят на GitHub Pages: продакшен-сборка (не dev-сервер Vite) лежит под
// подпутём /sales-new-year/ и открывается с хоста, который не localhost. Бэкенд — мок, исполняющий настоящий Code.gs.
// Две сборки: с вшитым адресом бэкенда (VITE_BACKEND_URL) и без него. PIN в вывод не попадает. Запуск: npm run check:dist
import { spawnSync } from 'node:child_process';
import { createReadStream, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { gzipSync } from 'node:zlib';
import { MOCK_ADMIN_PIN, MOCK_SCREEN_KEY, startMockBackend } from './mock-backend.mjs';

const browserPath = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].find((p) => p && existsSync(p));
if (!browserPath) throw new Error('Не найден Chrome/Edge: задайте CHROME_PATH');

const root = fileURLToPath(new URL('..', import.meta.url));
const PREFIX = '/sales-new-year/';
/** Chrome считает *.localhost безопасным контекстом (как https на github.io) и сам ведёт его на loopback; от `localhost` хост отличается, как и github.io. */
const SITE_HOST = 'square.localhost';
/** Бюджет первого JS экрана (то, что грузит index.html): спека 18. */
const FIRST_JS_KB = 600;
const GROUP_CODES = ['СР1', 'СР2', 'СР3', 'СР5', 'СР6', 'СР9'];
const EVIL = 'https://evil.example/exec';
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp',
  '.txt': 'text/plain; charset=utf-8', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg',
};
const failures = [];

/** Продакшен-сборка в `outDir`; `backend` пустой — переменная не задана совсем. */
function build(outDir, backend) {
  const env = { ...process.env };
  delete env.VITE_BACKEND_URL;
  delete env.NODE_ENV; // createServer из Vite выше выставил development, а сборка в CI стартует без NODE_ENV
  if (backend) env.VITE_BACKEND_URL = backend;
  const r = spawnSync(process.execPath, [join(root, 'node_modules/vite/bin/vite.js'), 'build', '--outDir', outDir, '--emptyOutDir', '--logLevel', 'error'], { cwd: root, env, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`vite build упал:\n${(r.stdout + r.stderr).slice(-1500)}`);
}

/** Как GitHub Pages: файлы только под префиксом, всё остальное 404 (абсолютный путь `/assets/…` в сборке не спрячется). */
function serve(dir) {
  const server = http.createServer((req, res) => {
    const { pathname } = new URL(req.url, 'http://x');
    if (!pathname.startsWith(PREFIX)) return void res.writeHead(404).end();
    const rel = decodeURIComponent(pathname.slice(PREFIX.length)) || 'index.html';
    const file = resolve(dir, rel.endsWith('/') ? `${rel}index.html` : rel);
    if (!file.startsWith(resolve(dir) + sep) || !existsSync(file) || !statSync(file).isFile()) return void res.writeHead(404).end();
    res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' });
    createReadStream(file).pipe(res);
  });
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok({
    origin: `http://${SITE_HOST}:${server.address().port}${PREFIX}`,
    close: () => new Promise((done) => server.close(done)),
  })));
}

const work = mkdtempSync(join(tmpdir(), 'check-dist-'));
const withBackend = join(work, 'with-backend');
const withoutBackend = join(work, 'without-backend');
const mock = await startMockBackend({ port: 0 });
const mockHost = new URL(mock.url).host;

const vite = await createServer({ logLevel: 'error', appType: 'custom', server: { middlewareMode: true } });
const fx = await vite.ssrLoadModule('/src/import/fixtures.ts');
await vite.close();

build(withBackend, mock.url);
build(withoutBackend, '');

/** Номер сборки: `version.json` лежит рядом с index.html, а его `build` вшит в бандл (по нему страницы узнают о новой версии). */
function checkBuildId(name, dir) {
  const file = join(dir, 'version.json');
  if (!existsSync(file)) return void failures.push(`${name}: в сборке нет version.json`);
  const id = JSON.parse(readFileSync(file, 'utf8')).build;
  if (typeof id !== 'string' || !id) return void failures.push(`${name}: в version.json нет номера сборки`);
  const baked = readdirSync(join(dir, 'assets')).some((f) => f.endsWith('.js') && readFileSync(join(dir, 'assets', f), 'utf8').includes(id));
  if (!baked) failures.push(`${name}: номер ${id} из version.json не вшит в бандлы`);
}
const site = await serve(withBackend);
const bare = await serve(withoutBackend);
const browser = await chromium.launch({ executablePath: browserPath });

/** Страница с наблюдением: любые ошибки консоли/страницы/сети и запросы на чужие хосты — провал. Запросы копятся в `requests`. */
async function open(name, context) {
  const page = await context.newPage();
  const requests = [];
  const fail = (message) => failures.push(`${name}: ${message}`);
  page.on('console', (m) => { if (m.type() === 'error') fail(`console: ${m.text()}`); });
  page.on('pageerror', (e) => fail(`pageerror: ${e.message}`));
  page.on('requestfailed', (r) => fail(`request failed: ${r.url()}`));
  page.on('response', (r) => { if (r.status() >= 400) fail(`HTTP ${r.status()}: ${r.url()}`); });
  page.on('request', (r) => {
    requests.push(r.url());
    const url = new URL(r.url());
    if (url.protocol === 'data:' || url.protocol === 'blob:') return;
    if (url.host !== mockHost && url.hostname !== SITE_HOST) fail(`запрос на чужой хост: ${url.host}`);
  });
  return { page, requests, fail, check: (ok, message) => { if (!ok) fail(message); } };
}

/** Экран площади готов: снимок пришёл (или демо), сцена посчитала вид. */
const squareReady = (page) => page.waitForFunction(() => window.__square?.prev, null, { timeout: 30_000 }).then(() => true, () => false);
/** Картинки площади на месте: фон, ёлка, атласы, Круэлла и шесть маскотов. */
const missingArt = (page) => page.evaluate(() => ['plaza', 'tree', 'toys', 'things', 'lead', 'mascot-СР1', 'mascot-СР2', 'mascot-СР3', 'mascot-СР5', 'mascot-СР6', 'mascot-СР9']
  .filter((k) => !window.__square.textures.exists(k)));
const stateText = (page) => page.$eval('.state', (e) => (e.hidden ? '' : e.textContent ?? '')).catch(() => '');

/** Первый JS экрана: скрипт-модуль index.html и его modulepreload, в gzip. */
function firstJsKb(dir) {
  const html = readFileSync(join(dir, 'index.html'), 'utf8');
  const files = [...html.matchAll(/(?:src|href)="\.\/(assets\/[^"]+\.js)"/g)].map((m) => m[1]);
  return files.reduce((sum, f) => sum + gzipSync(readFileSync(join(dir, f))).length, 0) / 1024;
}
const mockGets = (requests) => requests.filter((u) => u.startsWith(mock.url)).length;
/** Адрес evil.example сидит и в самой ссылке страницы (?backend=…), поэтому смотрим на хост запроса, а не на подстроку. */
const toEvil = (requests) => requests.some((u) => new URL(u).hostname === new URL(EVIL).hostname);

try {
  checkBuildId('сборка с бэкендом', withBackend);
  checkBuildId('сборка без бэкенда', withoutBackend);
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });

  {
    const kb = firstJsKb(withBackend);
    if (kb > FIRST_JS_KB) failures.push(`первый JS экрана ${kb.toFixed(0)} КБ gzip (бюджет ${FIRST_JS_KB})`);
    console.log(`первый JS экрана: ${kb.toFixed(0)} КБ gzip`);
  }

  {
    const { page, check } = await open('общий экран', context);
    await page.goto(`${site.origin}#k=${MOCK_SCREEN_KEY}`, { waitUntil: 'load' });
    check(await squareReady(page), 'площадь не получила снимок');
    check(await page.evaluate(() => window.isSecureContext), 'страница не в безопасном контексте: проверка не похожа на https');
    const missing = await missingArt(page);
    check(missing.length === 0, `не загрузились картинки: ${missing.join(', ')}`);
    check(await page.evaluate(() => !location.hash.includes('k=')), 'ключ остался в адресе');
    check(await page.evaluate(() => Object.keys(window.__square.kit.houses).length === 6 && window.__square.prev.facts.tree.hung.length > 0), 'нет домиков или игрушек на ёлке');
    check((await page.$eval('.offline', (e) => e.hidden).catch(() => null)) === true, 'показано «нет связи»');
    await page.close();
  }

  {
    const { page, check } = await open('до старта', context);
    await page.goto(`${bare.origin}?demo=start`, { waitUntil: 'load' });
    check(await squareReady(page), 'демо «до старта» не открылось');
    check((await stateText(page)).includes('Лавка открывается 1 декабря'), 'нет надписи «Лавка открывается 1 декабря»');
    await page.close();
  }

  {
    const { page, requests, check } = await open('админка', context);
    await page.goto(`${site.origin}admin.html`, { waitUntil: 'networkidle' });
    await page.fill('form[data-login] input[type="password"]', MOCK_ADMIN_PIN);
    await page.click('form[data-login] button[type="submit"]');
    await page.waitForSelector('[role="tab"][data-tab="import"]', { timeout: 8_000 }).catch(() => {});
    check(await page.locator('[role="tab"]').count() >= 10, 'после входа нет вкладок админки');
    check(!requests.some((u) => /\/assets\/xlsx-/.test(u)), 'чанк xlsx загружен до выбора файла');
    // чанк xlsx подгружается динамическим import() по относительному пути: выбор файла должен его получить
    await page.click('[role="tab"][data-tab="import"]');
    const chunk = page.waitForResponse((r) => /\/assets\/xlsx-.*\.js$/.test(r.url()), { timeout: 8_000 }).catch(() => null);
    const file = { name: 'pay.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: Buffer.from(fx.paymentsXlsx([
      { date: '2026-12-09', group: 'СР1', author: 'Тест Один', invoice: 'DIST-1' },
      { date: '2026-12-09', group: 'СР1', author: 'Тест Один', invoice: 'DIST-2' },
    ])) };
    await page.setInputFiles('[data-file="payments"]', file);
    const response = await chunk;
    check(response?.status() === 200 && response.url().includes(`${PREFIX}assets/`), `чанк xlsx не получен под ${PREFIX}`);
    await page.waitForFunction(() => document.querySelector('[data-report="payments"]')?.textContent?.includes('Оплат к загрузке: 2'), null, { timeout: 8_000 }).catch(() => {});
    check((await page.$eval('[data-report="payments"]', (e) => e.textContent ?? '').catch(() => '')).includes('Оплат к загрузке: 2'), 'превью оплат не появилось после выбора файла');
    await page.click('[role="tab"][data-tab="norms"]');
    check(await page.waitForSelector('[data-field="norm-experienced-quality"]', { timeout: 8_000 }).then(() => true, () => false), 'вкладка «Нормы и календарь» не отрисована');
    await page.close();
  }

  {
    const { page, check } = await open('страница РГ', context);
    await page.goto(`${site.origin}rg.html`, { waitUntil: 'networkidle' });
    check(await page.locator('form.login').count() === 1, 'нет формы входа');
    const options = await page.$$eval('form.login select option', (os) => os.map((o) => o.value));
    check(JSON.stringify(options) === JSON.stringify(GROUP_CODES), `группы в списке: ${JSON.stringify(options)}`);
    await page.close();
  }

  {
    // страница руководства «Снегурочки»: по ключу экрана, поляна — отдельным чанком Phaser
    const { page, check } = await open('страница руководства', context);
    await page.goto(`${site.origin}snegurochki.html#k=${MOCK_SCREEN_KEY}`, { waitUntil: 'load' });
    check(await page.waitForSelector('[data-lead-glade] canvas', { timeout: 30_000 }).then(() => true, () => false), 'поляна не отрисована');
    check(await page.waitForFunction(() => /СР1:/.test(document.querySelector('[data-lead-glade]')?.dataset.numbers ?? ''), null, { timeout: 30_000 }).then(() => true, () => false), 'на поляне нет чисел');
    await page.close();
  }

  {
    // ?backend= не уводит боевую сборку на чужой адрес (иначе по ссылке ушёл бы PIN), ?pollMs= не ускоряет опрос на чужом хосте
    const screen = await open('чужой backend на экране', context);
    await screen.page.goto(`${site.origin}?backend=${encodeURIComponent(EVIL)}&pollMs=500#k=${MOCK_SCREEN_KEY}`, { waitUntil: 'load' });
    screen.check(await squareReady(screen.page), 'с чужим ?backend= снимок не пришёл с вшитого адреса');
    await screen.page.waitForTimeout(2_500);
    screen.check(!toEvil(screen.requests), 'запрос ушёл на evil.example');
    screen.check(mockGets(screen.requests) <= 2, `?pollMs= ускорил опрос на чужом хосте: запросов к бэкенду ${mockGets(screen.requests)} за 2,5 с`);
    await screen.page.close();

    const admin = await open('чужой backend в админке', context);
    await admin.page.goto(`${site.origin}admin.html?backend=${encodeURIComponent(EVIL)}`, { waitUntil: 'networkidle' });
    await admin.page.fill('form[data-login] input[type="password"]', MOCK_ADMIN_PIN);
    await admin.page.click('form[data-login] button[type="submit"]');
    await admin.page.waitForSelector('[role="tab"][data-tab="import"]', { timeout: 8_000 }).catch(() => {});
    admin.check(await admin.page.locator('[role="tab"]').count() >= 10, 'вход в админку с чужим ?backend= не дошёл до вкладок');
    admin.check(!toEvil(admin.requests), 'PIN ушёл бы на evil.example');
    await admin.page.close();
  }

  {
    // сборка без адреса бэкенда: понятное сообщение, а не белый экран; демонстрация работает
    const noBackend = await open('без бэкенда', context);
    await noBackend.page.goto(bare.origin, { waitUntil: 'load' });
    await noBackend.page.waitForFunction(() => document.querySelector('.state')?.textContent?.includes('Игра ещё не запущена'), null, { timeout: 15_000 }).catch(() => {});
    noBackend.check((await stateText(noBackend.page)).includes('Игра ещё не запущена'), 'нет сообщения «Игра ещё не запущена»');
    await noBackend.page.goto(`${bare.origin}?demo=middle`, { waitUntil: 'load' });
    noBackend.check(await squareReady(noBackend.page), '?demo=middle: площадь не открылась');
    const missing = await missingArt(noBackend.page);
    noBackend.check(missing.length === 0, `?demo=middle: не загрузились картинки: ${missing.join(', ')}`);
    await noBackend.page.close();
  }

  await context.close();
} catch (e) {
  failures.push(`проверка прервалась: ${e.message}`);
} finally {
  await browser.close();
  await site.close();
  await bare.close();
  await mock.close();
  rmSync(work, { recursive: true, force: true });
}

if (failures.length) {
  console.error(`FAIL (${failures.length}):\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log('OK: собранный сайт под /sales-new-year/ — номер сборки, первый JS, площадь с ключом, до старта, админка (чанк xlsx), РГ, страница руководства, чужой ?backend=, сборка без бэкенда');
