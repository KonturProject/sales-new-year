// Снимки домиков во всех вариантах вещей: у каждой группы по вещи на каждом из 10 мест (вариант 1, 2, 3 — какая вещь
// места). Для проверки глазами: вещь не закрывает дверь, табличку и маскота. Нужен `npm run dev` (порт 5173).
// Запуск: node tools/shot-houses.mjs <папка>
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

const out = process.argv[2] ?? 'work/houses';
mkdirSync(out, { recursive: true });
/** Рамки домиков в пикселях кадра 1672×941. */
const BOX = { СР1: [40, 0, 480, 360], СР2: [0, 220, 420, 590], СР3: [1010, 0, 1400, 340], СР5: [1280, 120, 1672, 500], СР6: [0, 520, 560, 941], СР9: [1280, 440, 1672, 820] };
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
const p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
const errors = [];
p.on('pageerror', (e) => errors.push(e.message));
p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text().slice(0, 160)); });
await p.goto('http://127.0.0.1:5173/?demo=empty', { waitUntil: 'load' });
await p.waitForFunction(() => window.__square?.prev, null, { timeout: 30000 });
for (const v of [0, 1, 2]) {
  await p.evaluate((variant) => {
    const s = window.__square.prev.snapshot;
    const groups = ['СР1', 'СР2', 'СР3', 'СР5', 'СР6', 'СР9'];
    const places = { door: [201, 202, 203], window: [204, 205, 206], eave: [207, 208, 209], roof: [210, 211], porch: [212, 213], left: [301, 302, 303], right: [304, 305, 306], path: [307, 308], big: [309, 310, 311], live: [312, 313] };
    let id = 1000 * (variant + 1);
    const purchases = groups.flatMap((g) => Object.values(places).map((items) => {
      const item = items[variant % items.length];
      return { id: ++id, at: '2026-12-09T12:00:00+03:00', date: '2026-12-09', group: g, shop: item < 300 ? 'attic' : 'cellar', item, slot: null, employeeId: null, cancelledAt: null };
    }));
    window.__push({ ...s, version: s.version + 1 + variant, purchases });
  }, v);
  await p.waitForTimeout(1500);
  const count = await p.evaluate(() => Object.values(window.__square.kit.houses).reduce((n, h) => n + h.thingCount, 0));
  console.log(`вариант ${v + 1}: вещей ${count}`);
  const k = await p.evaluate(() => window.__square.cameras.main.zoom * 2 / (window.__square.game.config.width / innerWidth));
  for (const [g, [x0, y0, x1, y1]] of Object.entries(BOX)) {
    await p.screenshot({ path: `${out}/${g}-${v + 1}.png`, clip: { x: x0 * k, y: y0 * k, width: (x1 - x0) * k, height: (y1 - y0) * k } });
  }
  if (v === 0) await p.screenshot({ path: `${out}/all-1.png` });
}
console.log('ошибки:', JSON.stringify(errors));
await b.close();
