// Нагрузка экрана площади на продакшен-сборке, 1366×768 (офисный ноутбук): частота в событии ≥ 25 к/с при процессоре
// ×4 и ×6 и в ?quality=low, без нагрузки — ровные 60 (low — 30), скрытая вкладка — 0; текстуры ≤ 64 МБ; за SOAK_MIN минут (по умолчанию 10)
// демо с событиями число объектов сцены и узлов DOM не растёт больше чем на 5 %. Запуск: node tools/perf.mjs (SOAK_MIN=0 — без прогона).
import { spawnSync } from 'node:child_process';
import { createReadStream, existsSync, mkdtempSync, statSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const browserPath = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome']
  .find((p) => p && existsSync(p));
if (!browserPath) throw new Error('Не найден Chrome/Edge: задайте CHROME_PATH');
const SOAK_MIN = Number(process.env.SOAK_MIN ?? 10);
/** Финал (спека 11, 14.9): звезда с салютом и праздник — частота при процессоре ×4, текстуры, праздник FINALE_SOAK_MIN минут. */
const FINALE_SOAK_MIN = Number(process.env.FINALE_SOAK_MIN ?? 3);
/** Частота ровная: 60 (в ?quality=low — 30), в сцене при процессоре ×4 и ×6 — не ниже 25. */
const BUDGET = { sceneFps: 25, steadyFps: 60, lowFps: 30, textureMB: 64, growth: 0.05 };
/**
 * Финал (два дня до января): к площади добавляются листы семерых людей, маскотов и малышей (спека 15.4) — в обычном режиме
 * до 78 МБ, в лёгком — в общий предел 64 МБ. Меряется и на выходе малышей: там открыты двери.
 */
const FINALE_TEXTURE_MB = { normal: 78, low: 64 };
const root = fileURLToPath(new URL('..', import.meta.url));
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2' };
/** PART=square — только площадь, PART=finale — только финал (при работе над одним) */
const PART = process.env.PART;
const failures = [];
const check = (ok, m) => { if (!ok) failures.push(m); };

const out = mkdtempSync(join(tmpdir(), 'perf-'));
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
const browser = await chromium.launch({ executablePath: browserPath, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });

/** Сколько раз сцена обновилась за `ms`, в секунду (rAF с ограничителем идёт чаще, чем сцена рисуется). */
const steps = (page, ms) => page.evaluate((t) => new Promise((done) => {
  const sq = window.__square;
  const f0 = sq.ticks;
  setTimeout(() => done(((sq.ticks - f0) * 1000) / t), t);
}), ms);
const settled = (page) => page.waitForFunction(() => window.__square.settledForChecks, null, { timeout: 60_000 });
const replay = (page) => page.evaluate(() => {
  const s = window.__square.prev.snapshot;
  const now = window.__square.kit.now();
  const id = Math.max(0, ...s.commands.map((c) => c.id)) + 1;
  window.__push({ ...s, serverNow: now, version: s.version + 1, commands: [...s.commands, { id, at: now, kind: 'replay', group: null }] });
});

try {
  if (PART !== 'finale') for (const quality of (process.env.ORDER === 'low' ? ['&quality=low', ''] : ['', '&quality=low'])) {
    const page = await (await browser.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${base}?demo=full${quality}`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.__square?.prev, null, { timeout: 30_000 });
    await settled(page);
    const cdp = await page.context().newCDPSession(page);
    for (const rate of [1, 4, 6]) {
      await cdp.send('Emulation.setCPUThrottlingRate', { rate });
      await page.waitForTimeout(1500);
      const calm = await steps(page, 4000);
      await replay(page);
      await page.waitForTimeout(1200);
      const scene = await steps(page, 5000);
      const label = `${quality ? 'quality=low' : 'обычное'}, процессор ×${rate}`;
      console.log(`${label}: покой ${calm.toFixed(1)} к/с, сцена ${scene.toFixed(1)} к/с`);
      const cap = quality ? BUDGET.lowFps : BUDGET.steadyFps;
      check(calm <= cap + 1, `${label}: в покое ${calm.toFixed(1)} к/с (выше ${cap})`);
      if (rate === 1) check(calm >= cap - 3, `${label}: в покое ${calm.toFixed(1)} к/с (ниже ровных ${cap})`);
      if (rate > 1) check(scene >= BUDGET.sceneFps, `${label}: в сцене ${scene.toFixed(1)} к/с (< ${BUDGET.sceneFps})`);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
      await settled(page);
    }
    if (!quality) {
      const mb = await page.evaluate(() => Object.values(window.__square.textures.list).reduce((s, t) => s + t.source.reduce((a, src) => a + src.width * src.height * 4, 0), 0) / 1048576);
      console.log(`текстуры ${mb.toFixed(2)} МБ`);
      check(mb <= BUDGET.textureMB, `текстуры ${mb.toFixed(2)} МБ (> ${BUDGET.textureMB})`);
      // вкладка в фоне: браузер не даёт ей кадров, сцена стоит (Phaser сам цикл не останавливает)
      const other = await page.context().newPage();
      await other.bringToFront();
      await page.waitForTimeout(1000);
      const hidden = await steps(page, 3000);
      await other.close();
      console.log(`вкладка в фоне: ${hidden.toFixed(1)} к/с`);
      // Chrome будит фоновую вкладку раз в секунду; в окно 3 с иногда попадает 4 тика — 1,3 к/с. Смысл — «почти не рисует»
      check(hidden <= 2, `вкладка в фоне рисует ${hidden.toFixed(1)} к/с`);
    }
    check(errors.length === 0, `ошибки страницы: ${errors.join(' | ')}`);
    await page.close();
  }

  // ── финал: звезда и салют pixelfx, праздник; лёгкий режим тоже ──
  if (PART !== 'square') for (const quality of ['', '&quality=low']) {
    const label = quality ? 'quality=low' : 'обычное';
    const page = await (await browser.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const cdp = await page.context().newCDPSession(page);
    // церемония на ×2 (быстрее дойти до звезды); шаг звезды — салют pixelfx и сияние за ёлкой — при процессоре ×4
    await page.goto(`${base}?demo=late&speed=2${quality}`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.__square?.prev, null, { timeout: 30_000 });
    await settled(page);
    await page.evaluate(() => { const s = window.__square.prev.snapshot; window.__push({ ...s, version: s.version + 1, finale: { cutoff: s.paymentsImportedThrough ?? '2026-12-23', at: s.serverNow } }); });
    const texturesMB = () => page.evaluate(() => Object.values(window.__square.textures.list).reduce((s, t) => s + t.source.reduce((a, src) => a + src.width * src.height * 4, 0), 0) / 1048576);
    const cap = quality ? FINALE_TEXTURE_MB.low : FINALE_TEXTURE_MB.normal;
    // ночь: двери открыты, малыши бегут, маскоты и камера тоже
    await page.waitForFunction(() => window.__square.kit.kids.doors.openNow.length > 0, null, { timeout: 30_000, polling: 50 });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    const kids = await steps(page, 2500);
    const peak = await texturesMB();
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    console.log(`финал, ${label}: малыши выбегают, процессор ×4 — ${kids.toFixed(1)} к/с, текстуры ${peak.toFixed(2)} МБ`);
    check(kids >= BUDGET.sceneFps, `финал, ${label}: выход малышей ${kids.toFixed(1)} к/с (< ${BUDGET.sceneFps})`);
    check(peak <= cap, `финал, ${label}: текстуры на выходе малышей ${peak.toFixed(2)} МБ (> ${cap})`);
    await page.waitForFunction(() => document.body.dataset.finaleAct === 'star', null, { timeout: 200_000, polling: 250 });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    // генеральный директор снизу экрана (спека 16): вырастает и говорит — слой страницы поверх площади
    await page.waitForFunction(() => document.body.dataset.greeting === 'rise', null, { timeout: 60_000, polling: 50 });
    const greet = await steps(page, 3000);
    console.log(`финал, ${label}: генеральный директор при процессоре ×4 — ${greet.toFixed(1)} к/с`);
    check(greet >= BUDGET.sceneFps, `финал, ${label}: генеральный директор ${greet.toFixed(1)} к/с (< ${BUDGET.sceneFps})`);
    // салют после него; не начался — провал, а не замер чего-то другого
    await page.waitForFunction(() => window.__square.kit.sky.active, null, { timeout: 30_000, polling: 50 });
    const star = await steps(page, 4000);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    console.log(`финал, ${label}: звезда и салют при процессоре ×4 — ${star.toFixed(1)} к/с`);
    check(star >= BUDGET.sceneFps, `финал, ${label}: звезда и салют ${star.toFixed(1)} к/с (< ${BUDGET.sceneFps})`);
    // праздник после финала (сразу после перезагрузки), процессор ×4
    await page.goto(`${base}?demo=finale${quality}`, { waitUntil: 'load' });
    await page.waitForFunction(() => document.body.dataset.finaleAct === 'picture' && window.__square.party.active, null, { timeout: 30_000 });
    await page.waitForTimeout(3000);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await page.waitForTimeout(1500);
    const party = await steps(page, 5000);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    console.log(`финал, ${label}: праздник при процессоре ×4 — ${party.toFixed(1)} к/с`);
    check(party >= BUDGET.sceneFps, `финал, ${label}: праздник ${party.toFixed(1)} к/с (< ${BUDGET.sceneFps})`);
    {
      const mb = await texturesMB();
      console.log(`финал, ${label}: текстуры с листами финала ${mb.toFixed(2)} МБ`);
      check(mb <= cap, `финал, ${label}: текстуры ${mb.toFixed(2)} МБ (> ${cap})`);
    }
    if (!quality && FINALE_SOAK_MIN > 0) {
      // праздник часами: постоянные объекты, узлы DOM и твины не копятся (следы, пыль, искры, облачка, снежки — мимолётные)
      const count = () => page.evaluate(async () => {
        const passing = new Set(['print', 'smoke', 'spark', 'flake']);
        const objects = () => window.__square.children.list.filter((o) => !passing.has(o.texture?.key) && o.type !== 'Arc' && !(o.type === 'Text' && o.style?.backgroundColor === '#fff6e2') && !(o.type === 'Triangle' && o.fillColor === 0xfff6e2)).length;
        // твины мимолётных (угасание следов 14 с, пыль) — по числу шагов, не утечка
        const tweens = () => window.__square.tweens.getTweens().filter((tw) => !passing.has(tw.targets?.[0]?.texture?.key)).length;
        const at = () => ({ objects: objects(), dom: document.getElementsByTagName('*').length, tweens: tweens() });
        let min = at();
        for (let i = 0; i < 12; i++) {
          await new Promise((r) => setTimeout(r, 500));
          const c = at();
          min = { objects: Math.min(min.objects, c.objects), dom: Math.min(min.dom, c.dom), tweens: Math.min(min.tweens, c.tweens) };
        }
        return min;
      });
      // праздник разгоняется (после перезагрузки сценок ещё нет) — начало замера после разгона
      await page.waitForTimeout(20_000);
      const start = await count();
      await page.waitForTimeout(FINALE_SOAK_MIN * 60_000);
      const fin = await count();
      console.log(`праздник ${FINALE_SOAK_MIN} мин: объекты ${start.objects} → ${fin.objects}, узлы DOM ${start.dom} → ${fin.dom}, твины ${start.tweens} → ${fin.tweens}`);
      check(fin.objects <= start.objects * (1 + BUDGET.growth), `праздник: объекты сцены растут: ${start.objects} → ${fin.objects}`);
      check(fin.dom <= start.dom * (1 + BUDGET.growth), `праздник: узлы DOM растут: ${start.dom} → ${fin.dom}`);
      check(fin.tweens <= start.tweens + 40, `праздник: твины копятся: ${start.tweens} → ${fin.tweens}`);
    }
    check(errors.length === 0, `финал, ${label}: ошибки страницы: ${errors.join(' | ')}`);
    await page.close();
  }

  if (SOAK_MIN > 0 && PART !== 'finale') {
    const page = await (await browser.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
    await page.goto(`${base}?demo=middle`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.__square?.prev, null, { timeout: 30_000 });
    await settled(page);
    // утечка — то, что копится и не уходит. Следы на снегу (живут 14 с), дым и искры — временные: маскоты теперь много
    // ходят (гости, каток), и таких в любой момент десятки. Их не считаем; остальное — минимум за 6 с
    const count = () => page.evaluate(async () => {
      const passing = new Set(['print', 'smoke', 'spark']);
      const objects = () => window.__square.children.list.filter((o) => !passing.has(o.texture?.key)).length;
      const at = () => ({ objects: objects(), dom: document.getElementsByTagName('*').length, tweens: window.__square.tweens.getTweens().length });
      let min = at();
      for (let i = 0; i < 12; i++) {
        await new Promise((r) => setTimeout(r, 500));
        const c = at();
        min = { objects: Math.min(min.objects, c.objects), dom: Math.min(min.dom, c.dom), tweens: Math.min(min.tweens, c.tweens) };
      }
      return min;
    });
    const start = await count();
    const end = Date.now() + SOAK_MIN * 60_000;
    let k = 0;
    while (Date.now() < end) {
      await page.evaluate((n) => {
        const s = window.__square.prev.snapshot;
        const now = window.__square.kit.now();
        const today = now.slice(0, 10);
        const groups = ['СР1', 'СР2', 'СР3', 'СР5', 'СР6', 'СР9'];
        const id = Math.max(0, ...s.commands.map((c) => c.id)) + 1;
        const g = groups[n % 6];
        const kind = ['payment', 'salute', 'replay', 'snowball'][n % 4];
        if (kind === 'payment') {
          const cur = s.provisional.find((x) => x.group === g && x.date === today)?.count ?? 0;
          window.__push({ ...s, serverNow: now, version: s.version + 1, lastPaymentAt: now, provisional: [...s.provisional.filter((x) => !(x.group === g && x.date === today)), { date: today, group: g, count: cur + 1 }] });
        } else {
          window.__push({ ...s, serverNow: now, version: s.version + 1, commands: [...s.commands, { id, at: now, kind, group: kind === 'snowball' ? g : null }] });
        }
      }, k++);
      await page.waitForTimeout(20_000);
    }
    await settled(page);
    await page.waitForTimeout(16_000);
    const fin = await count();
    console.log(`прогон ${SOAK_MIN} мин, событий ${k}: объекты ${start.objects} → ${fin.objects}, узлы DOM ${start.dom} → ${fin.dom}, твины ${start.tweens} → ${fin.tweens}`);
    check(fin.objects <= start.objects * (1 + BUDGET.growth), `объекты сцены растут: ${start.objects} → ${fin.objects}`);
    check(fin.dom <= start.dom * (1 + BUDGET.growth), `узлы DOM растут: ${start.dom} → ${fin.dom}`);
    await page.close();
  }
} finally {
  await browser.close();
  server.close();
}

if (failures.length) {
  console.error(`\nПровалов: ${failures.length}`);
  for (const f of failures) console.error(`  ${f}`);
  process.exit(1);
}
console.log('\nperf — всё в бюджете');
