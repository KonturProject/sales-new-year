// Нагрузка поляны Снегурочек в кабинете РГ на продакшен-сборке, 1366×768 (офисный ноутбук), мок на настоящем Code.gs:
// (а) миниатюра SOAK_MIN минут (по умолчанию 10, перед выпуском — 30): узлы DOM и память JS растут ≤ 5 %;
// (б) 20 раз «Развернуть/Свернуть» — один canvas; раскрыто — ≤ 31 к/с, при процессоре ×4 — ≥ 25;
// (в) вкладка в фоне — ≤ 2 к/с; (г) раскрыто и идёт падение: ввод в поле суммы — до отрисовки < 100 мс;
// (д) после финала недели все шесть групп падают с нуля разом: тел ≤ 40, при процессоре ×4 — ≥ 25 к/с, ввод < 100 мс;
// (е) шесть чужих платёжек — очередь крупных планов: при процессоре ×4 — ≥ 25 к/с, тел ≤ 40, ввод < 100 мс; без звука и со звуком;
// (ж) свёрнутый кабинет в покое 10 с: снежинки падают, раскладок ≤ 3/с и пересчётов стилей ≤ 5/с.
// Запуск: npm run perf:snow (SOAK_MIN=0 — без прогона).
import { spawnSync } from 'node:child_process';
import { createReadStream, existsSync, mkdtempSync, statSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { MOCK_ADMIN_PIN, startMockBackend } from './mock-backend.mjs';

const browserPath = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome']
  .find((p) => p && existsSync(p));
if (!browserPath) throw new Error('Не найден Chrome/Edge: задайте CHROME_PATH');
const SOAK_MIN = Number(process.env.SOAK_MIN ?? 10);
const BUDGET = { capFps: 31, slowFps: 25, hiddenFps: 2, inputMs: 100, growth: 0.05, bodies: 40, idleLayouts: 3, idleStyles: 5 };
/** Сколько секунд смотрим на свёрнутый кабинет в покое. */
const IDLE_SEC = 10;
const root = fileURLToPath(new URL('..', import.meta.url));
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2', '.woff': 'font/woff', '.mp3': 'audio/mpeg' };
const failures = [];
const check = (ok, m) => { if (!ok) failures.push(m); };

const out = mkdtempSync(join(tmpdir(), 'perf-snow-'));
const r = spawnSync(process.execPath, [join(root, 'node_modules/vite/bin/vite.js'), 'build', '--outDir', out, '--emptyOutDir', '--logLevel', 'error'], { cwd: root, encoding: 'utf8' });
if (r.status !== 0) throw new Error(`vite build упал:\n${(r.stdout + r.stderr).slice(-1500)}`);
const server = http.createServer((req, res) => {
  const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname.slice(1)) || 'index.html';
  const file = resolve(out, rel);
  if (!file.startsWith(resolve(out) + sep) || !existsSync(file) || !statSync(file).isFile()) return void res.writeHead(404).end();
  res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' });
  createReadStream(file).pipe(res);
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const base = `http://127.0.0.1:${server.address().port}/`;
const mock = await startMockBackend({ port: 0, demo: 'middle' });
const browser = await chromium.launch({ executablePath: browserPath, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-precise-memory-info'] });

/** Сколько раз сцена поляны обновилась за `ms`, в секунду. */
const fps = (page, ms) => page.evaluate((t) => new Promise((done) => {
  const f0 = window.__glade.frames;
  setTimeout(() => done(((window.__glade.frames - f0) * 1000) / t), t);
}), ms);

async function openCabinet(m = mock, query = '') {
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${base}rg.html?backend=${encodeURIComponent(m.url)}${query}`, { waitUntil: 'load' });
  await page.selectOption('select', 'СР1');
  await page.fill('input[type=password]', m.groupPins['СР1']);
  await page.click('button[type=submit]');
  await page.waitForSelector('[data-glade-mini] [data-glade-group] .num', { timeout: 30_000 });
  return { page, errors };
}
const expand = async (page) => {
  await page.click('[data-glade-expand]');
  await page.waitForSelector('[data-snow-glade] canvas', { timeout: 30_000 });
};
/** Самая долгая задержка от ввода в поле суммы до ближайшей отрисовки, мс. */
async function inputLag(page) {
  await page.evaluate(() => {
    window.__lag = [];
    document.querySelector('[data-pay-amount]').addEventListener('input', (e) => {
      const t0 = e.timeStamp;
      requestAnimationFrame(() => requestAnimationFrame((t1) => window.__lag.push(t1 - t0)));
    });
  });
  await page.click('[data-pay-amount]');
  for (const ch of '12345') {
    await page.keyboard.type(ch);
    await page.waitForTimeout(150);
  }
  return page.evaluate(() => Math.max(...window.__lag));
}
const collapse = async (page) => {
  await page.click('[data-glade-collapse]');
  await page.waitForSelector('.snow-block.expanded', { state: 'detached' });
};

try {
  {
    // (ж) свёрнутый кабинет в покое (07.12 у РГ лагала камера в Zoom): снежинки падают, а страница не пересчитывает
    // раскладку и стили каждый кадр — движение только на видеокарте
    const { page, errors } = await openCabinet();
    await page.waitForTimeout(3000);
    const tops = () => page.evaluate(() => [...document.querySelectorAll('[data-glade-mini] .flake')].map((f) => f.getBoundingClientRect().top));
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Performance.enable');
    const metrics = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value]));
    const t0 = await tops();
    const m0 = await metrics();
    await page.waitForTimeout(IDLE_SEC * 1000);
    const m1 = await metrics();
    const t1 = await tops();
    const layouts = (m1.LayoutCount - m0.LayoutCount) / IDLE_SEC;
    const styles = (m1.RecalcStyleCount - m0.RecalcStyleCount) / IDLE_SEC;
    const moved = t0.filter((y, i) => Math.abs(t1[i] - y) > 0.5).length;
    console.log(`свёрнуто в покое: раскладок ${layouts.toFixed(1)}/с, пересчётов стилей ${styles.toFixed(1)}/с, снежинок сдвинулось ${moved} из ${t0.length}`);
    check(layouts <= BUDGET.idleLayouts, `свёрнуто в покое: раскладок ${layouts.toFixed(1)}/с (выше ${BUDGET.idleLayouts})`);
    check(styles <= BUDGET.idleStyles, `свёрнуто в покое: пересчётов стилей ${styles.toFixed(1)}/с (выше ${BUDGET.idleStyles})`);
    check(t0.length > 0 && moved === t0.length, `снежинки миниатюры стоят: сдвинулось ${moved} из ${t0.length}`);
    check(errors.length === 0, `ошибки страницы: ${errors.join(' | ')}`);
    await page.context().close();
  }

  {
    const { page, errors } = await openCabinet();
    // (б) 20 раскрытий — один canvas; частота раскрытого вида
    await expand(page);
    for (let i = 0; i < 19; i++) {
      await collapse(page);
      await expand(page);
    }
    const canvases = await page.locator('canvas').count();
    console.log(`20 раскрытий: canvas ${canvases}`);
    check(canvases === 1, `после 20 раскрытий canvas: ${canvases}`);
    await page.waitForTimeout(1500);
    const cdp = await page.context().newCDPSession(page);
    for (const rate of [1, 4]) {
      await cdp.send('Emulation.setCPUThrottlingRate', { rate });
      await page.waitForTimeout(1500);
      const f = await fps(page, 4000);
      console.log(`раскрыто, процессор ×${rate}: ${f.toFixed(1)} к/с`);
      check(f <= BUDGET.capFps, `процессор ×${rate}: ${f.toFixed(1)} к/с (выше ${BUDGET.capFps})`);
      if (rate > 1) check(f >= BUDGET.slowFps, `процессор ×${rate}: ${f.toFixed(1)} к/с (< ${BUDGET.slowFps})`);
    }
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });

    // (г) раскрыто и идёт падение: от нажатия до ближайшей отрисовки
    await page.fill('[data-pay-amount]', '280000');
    await page.click('[data-pay-form] button[type=submit]');
    await page.waitForFunction(() => Number(document.querySelector('[data-snow-glade]')?.dataset.bodies ?? 0) > 0, null, { timeout: 30_000 });
    const lag = await inputLag(page);
    console.log(`ввод во время падения: до ${lag.toFixed(0)} мс`);
    check(lag < BUDGET.inputMs, `ввод во время падения: ${lag.toFixed(0)} мс (≥ ${BUDGET.inputMs})`);

    // (в) вкладка в фоне
    const other = await page.context().newPage();
    await other.bringToFront();
    await page.waitForTimeout(1000);
    const hidden = await fps(page, 3000);
    await other.close();
    console.log(`вкладка в фоне: ${hidden.toFixed(1)} к/с`);
    check(hidden <= BUDGET.hiddenFps, `вкладка в фоне рисует ${hidden.toFixed(1)} к/с`);
    check(errors.length === 0, `ошибки страницы: ${errors.join(' | ')}`);
    await page.context().close();
  }

  {
    // (д) понедельник 14.12: неделя 1 подведена, у всех шести групп рубли недели 2 — после финала падают разом
    const m = await startMockBackend({ port: 0, demo: 'middle', realClock: false });
    try {
      m.backend.advance(Date.parse('2026-12-14T10:00:00+03:00') - m.backend.now());
      const closed = m.backend.post({ action: 'closeWeek', pin: MOCK_ADMIN_PIN, week: '1' });
      if (!closed.ok) throw new Error(`closeWeek: ${JSON.stringify(closed)}`);
      for (const g of Object.keys(m.groupPins)) {
        const r = m.backend.post({ action: 'addPayment', group: g, groupPin: m.groupPins[g], delta: 1, amount: 20_000_000, ref: `perf-snow-${g}` });
        if (!r.ok) throw new Error(`addPayment ${g}: ${JSON.stringify(r)}`);
      }
      const { page, errors } = await openCabinet(m);
      await page.waitForSelector('[data-final-badge]:not([hidden])', { timeout: 30_000 });
      await page.click('[data-final-badge]');
      await page.waitForSelector('[data-snow-glade] canvas', { timeout: 30_000 });
      await page.waitForFunction(() => document.querySelector('[data-snow-glade]')?.dataset.final === 'award', null, { timeout: 30_000 });
      await page.waitForFunction(() => document.querySelector('[data-snow-glade]')?.dataset.final === '', null, { timeout: 30_000 });
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
      const falling = () => page.evaluate(() => (document.querySelector('[data-snow-glade]')?.dataset.falling ?? '').split(',').filter(Boolean).length);
      let peak = 0;
      const watch = setInterval(() => void page.evaluate(() => Number(document.querySelector('[data-snow-glade]')?.dataset.bodies ?? 0)).then((b) => { peak = Math.max(peak, b); }, () => {}), 100);
      await page.waitForTimeout(800);
      const groups = await falling();
      const f = await fps(page, 4000);
      clearInterval(watch);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
      const lag = await inputLag(page);
      console.log(`после финала падают ${groups} групп: ${f.toFixed(1)} к/с при процессоре ×4, тел до ${peak}, ввод до ${lag.toFixed(0)} мс`);
      check(groups === 6, `после финала падают ${groups} групп из 6`);
      check(f >= BUDGET.slowFps, `после финала, процессор ×4: ${f.toFixed(1)} к/с (< ${BUDGET.slowFps})`);
      check(peak > 0 && peak <= BUDGET.bodies, `тел на поляне: ${peak}`);
      check(lag < BUDGET.inputMs, `ввод после финала: ${lag.toFixed(0)} мс (≥ ${BUDGET.inputMs})`);
      check(errors.length === 0, `ошибки страницы: ${errors.join(' | ')}`);
      await page.context().close();
    } finally {
      await m.close();
    }
  }

  {
    // (е) шесть чужих платёжек: крупные планы по очереди; без звука и со звуком (нажата «Звук»)
    const m = await startMockBackend({ port: 0, demo: 'middle' });
    try {
      for (const withSound of [false, true]) {
        const { page, errors } = await openCabinet(m, '&pollMs=1000');
        await expand(page);
        await page.waitForFunction(() => document.querySelector('[data-snow-glade]')?.dataset.zoom === '1.00', null, { timeout: 30_000 });
        if (withSound) await page.click('[data-glade-head] [data-sound]');
        for (const [i, g] of ['СР2', 'СР3', 'СР5', 'СР6', 'СР9', 'СР2'].entries()) {
          const r = m.backend.post({ action: 'addPayment', group: g, groupPin: m.groupPins[g], delta: 1, amount: 20_000_000, ref: `perf-snow-e-${withSound}-${i}` });
          if (!r.ok) throw new Error(`addPayment ${g}: ${JSON.stringify(r)}`);
        }
        await page.waitForFunction(() => (document.querySelector('[data-snow-glade]')?.dataset.closeup ?? '') !== '', null, { timeout: 30_000 });
        const queued = await page.evaluate(() => document.querySelector('[data-snow-glade]')?.dataset.queue ?? '');
        const cdp = await page.context().newCDPSession(page);
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
        let peak = 0;
        const shots = new Set();
        const watch = setInterval(() => void page.evaluate(() => [Number(document.querySelector('[data-snow-glade]')?.dataset.bodies ?? 0), document.querySelector('[data-snow-glade]')?.dataset.closeup ?? '']).then(([b, c]) => {
          peak = Math.max(peak, b);
          if (c) shots.add(c);
        }, () => {}), 100);
        await page.waitForTimeout(800);
        const f = await fps(page, 4000);
        clearInterval(watch);
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
        const lag = await inputLag(page);
        const audio = await page.evaluate(() => window.__snowAudio ?? null);
        const tag = withSound ? 'со звуком' : 'без звука';
        console.log(`крупные планы ${tag}: очередь ${queued}, планы ${[...shots].join(',')}, ${f.toFixed(1)} к/с при процессоре ×4, тел до ${peak}, ввод до ${lag.toFixed(0)} мс${withSound ? `, звук: ${audio?.state}, скачано ${audio?.fetched.length}` : ''}`);
        check(queued.split(',').filter(Boolean).length >= 3, `${tag}: в очереди ${queued}`);
        check(f >= BUDGET.slowFps, `крупные планы ${tag}, процессор ×4: ${f.toFixed(1)} к/с (< ${BUDGET.slowFps})`);
        check(peak > 0 && peak <= BUDGET.bodies, `крупные планы ${tag}: тел ${peak}`);
        check(lag < BUDGET.inputMs, `ввод во время крупных планов ${tag}: ${lag.toFixed(0)} мс (≥ ${BUDGET.inputMs})`);
        if (withSound) check(audio?.created === true && audio.fetched.length > 0, `звук не включился: ${JSON.stringify(audio)}`);
        check(errors.length === 0, `ошибки страницы: ${errors.join(' | ')}`);
        await page.context().close();
      }
    } finally {
      await m.close();
    }
  }

  if (SOAK_MIN > 0) {
    // (а) миниатюра: утечка — то, что копится и не уходит; берём минимум за 6 с
    const { page, errors } = await openCabinet();
    const count = () => page.evaluate(async () => {
      const at = () => ({ dom: document.getElementsByTagName('*').length, heap: performance.memory?.usedJSHeapSize ?? 0 });
      let min = at();
      for (let i = 0; i < 12; i++) {
        await new Promise((r) => setTimeout(r, 500));
        const c = at();
        min = { dom: Math.min(min.dom, c.dom), heap: Math.min(min.heap, c.heap) };
      }
      return min;
    });
    await page.waitForTimeout(5000);
    const start = await count();
    const end = Date.now() + SOAK_MIN * 60_000;
    let k = 0;
    // платёжка и «Убрать последнюю» по очереди: в кабинете не больше 15 платёжек в день
    while (Date.now() < end) {
      if (k % 2 === 0) {
        await page.fill('[data-pay-amount]', String(1000 + (k % 7) * 500));
        await page.click('[data-pay-form] button[type=submit]');
      } else {
        await page.click('[data-pay-remove]');
        await page.waitForSelector('dialog.ask[open]');
        await page.waitForTimeout(600);
        await page.click('dialog.ask button.primary');
      }
      k++;
      await page.waitForTimeout(30_000);
    }
    await page.waitForTimeout(6000);
    const fin = await count();
    const ticks = await page.evaluate(() => Number(document.querySelector('[data-glade-mini]')?.dataset.ticks ?? 0));
    console.log(`миниатюра ${SOAK_MIN} мин, платёжек и снятий ${k}, тактов ${ticks}: узлы DOM ${start.dom} → ${fin.dom}, память ${(start.heap / 1048576).toFixed(1)} → ${(fin.heap / 1048576).toFixed(1)} МБ`);
    check(fin.dom <= start.dom * (1 + BUDGET.growth), `узлы DOM растут: ${start.dom} → ${fin.dom}`);
    check(fin.heap <= start.heap * (1 + BUDGET.growth), `память растёт: ${start.heap} → ${fin.heap}`);
    check(ticks >= SOAK_MIN * 50, `такт миниатюры шёл не каждую секунду: ${ticks}`);
    check(errors.length === 0, `ошибки страницы: ${errors.join(' | ')}`);
    await page.context().close();
  }
} finally {
  await browser.close();
  await mock.close();
  server.close();
}

if (failures.length) {
  console.log(`\nНе в бюджете (${failures.length}):`);
  for (const f of failures) console.log(`  ✗ ${f}`);
  process.exit(1);
}
console.log('\nperf:snow — всё в бюджете');
