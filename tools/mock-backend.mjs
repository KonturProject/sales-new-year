// ТОЛЬКО МОК: локальный сервер площади для разработки и проверок. Выполняет настоящий apps-script/Code.gs поверх подделок
// сервисов Google и кладёт в него демо (вымышленные сотрудники из src/demo/demo.ts). Админ-PIN здесь 1234, ключ экрана —
// тестовый: оба известны и описаны здесь, в боевом развёртывании их задаёт человек и сервер.
// Запуск: npm run mock-backend [-- демо]  → http://127.0.0.1:8788/exec ; часы идут от «сейчас» демо.
import http from 'node:http';
import { pathToFileURL } from 'node:url';
import { createServer as createVite } from 'vite';
import { loadBackend, TEST_SCREEN_KEY } from '../apps-script/test/gas-harness.mjs';

export const MOCK_ADMIN_PIN = '1234';
export const MOCK_SCREEN_KEY = TEST_SCREEN_KEY;

function must(result, what) {
  if (!result.ok) throw new Error(`Мок: не удалось ${what}: ${result.error}`);
  return result;
}

/**
 * Кладёт демо в сервер его же действиями; покупки — прямо в лист, чтобы у них были свои даты и время. Суммы счетов —
 * `demoKop(номер)`, рубли сегодняшних платёжек — из `money` демо, планы Снегурочек — выдуманные `snow` демо.
 */
function seed(backend, s, demoKop) {
  const as = (body) => ({ pin: MOCK_ADMIN_PIN, ...body });
  if (!s.staff.length) return;
  must(backend.post(as({ action: 'setStaff', staff: s.staff.map((e) => ({ name: e.name, shortName: e.shortName, group: e.group, baseLevel: e.baseLevel, paymentPlan: e.paymentPlan })) })), 'загрузить штат');
  const nameById = Object.fromEntries(s.staff.map((e) => [e.id, e.name]));
  const through = s.paymentsImportedThrough;
  if (through) {
    must(backend.post(as({ action: 'importFunnel', through, rows: s.funnel.map((r) => ({ name: nameById[r.employeeId], date: r.date, quality: r.quality, long: r.long })) })), 'загрузить воронку');
    must(backend.post(as({ action: 'importPayments', from: '2026-12-01', to: through, rows: s.payments.map((p) => ({ ...p, amount: demoKop(p.invoice) })) })), 'загрузить оплаты');
  }
  for (const p of s.provisional) {
    const amount = (s.money ?? []).find((m) => m.date === p.date && m.group === p.group)?.kop ?? 0;
    must(backend.post(as({ action: 'setProvisional', date: p.date, group: p.group, count: p.count, amount })), 'внести платёжки');
  }
  if (s.snow) must(backend.post(as({ action: 'setSnow', plans: s.snow.plans, threshold: s.snow.threshold })), 'задать планы Снегурочек');
  const idByName = Object.fromEntries(backend.get({}).staff.map((e) => [e.name, e.id]));
  backend.run('writeRows_', 'Purchases', s.purchases.map((p) => [
    String(p.id), p.at, p.date, p.group, p.shop, String(p.item), p.slot === null ? '' : String(p.slot),
    p.employeeId ? idByName[nameById[p.employeeId]] ?? '' : '', `seed-${p.id}`, '', '', p.note ?? '', p.color ?? '',
  ]));
  if (s.finale) must(backend.post(as({ action: 'setFinale', cutoff: s.finale.cutoff })), 'провести финал');
  backend.run('bump_', s.lastPaymentAt ? { lastPaymentAt: s.lastPaymentAt } : {});
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

/** Поднимает мок на 127.0.0.1 (`port: 0` — свободный). Возвращает адрес `/exec`, PIN групп и `close()`. */
/** `extraPurchases` — покупки сверх демо (номера выдаются после демо), например старые вещи снаружи без цвета. */
/** `latencyMs` — задержка каждого ответа (проверки крупного плана при медленной сети). */
export async function startMockBackend({ port = 8788, demo = 'middle', realClock = true, extraPurchases = [], latencyMs = 0 } = {}) {
  const vite = await createVite({ logLevel: 'error', appType: 'custom', server: { middlewareMode: true } });
  let snapshot;
  let demoKop;
  try {
    const module = await vite.ssrLoadModule('/src/demo/demo.ts');
    demoKop = module.demoKop;
    snapshot = module.demoSnapshot(demo);
    const last = Math.max(0, ...snapshot.purchases.map((p) => p.id));
    snapshot.purchases.push(...extraPurchases.map((p, i) => ({ employeeId: null, slot: null, cancelledAt: null, at: snapshot.serverNow, date: snapshot.serverNow.slice(0, 10), ...p, id: last + 1 + i })));
  } finally {
    await vite.close();
  }
  const startAt = Date.parse(snapshot.serverNow);
  const backend = loadBackend({ adminPin: MOCK_ADMIN_PIN, startAt, realClock: false });
  seed(backend, snapshot, demoKop);
  const { groupPins } = must(backend.post({ action: 'setGroupPins', pin: MOCK_ADMIN_PIN }), 'выпустить PIN групп');
  // дальше часы мока идут вместе с настоящими, начиная с «сейчас» демо
  const started = Date.now();
  const tick = () => { if (realClock) backend.advance(Date.now() - started - (backend.now() - startAt)); };

  const server = http.createServer(async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', 'content-type');
    const url = new URL(req.url, 'http://localhost');
    if (req.method === 'OPTIONS') return void res.writeHead(204).end();
    if (url.pathname !== '/exec' || (req.method !== 'GET' && req.method !== 'POST')) return void res.writeHead(404).end();
    if (latencyMs > 0) await new Promise((r) => setTimeout(r, latencyMs));
    tick();
    const result = req.method === 'GET' ? backend.get({ k: '', ...Object.fromEntries(url.searchParams) }) : backend.postRaw(await readBody(req));
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' }).end(JSON.stringify(result));
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', resolve);
  });
  return {
    url: `http://127.0.0.1:${server.address().port}/exec`,
    groupPins,
    backend,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const demo = process.argv[2] ?? 'middle';
  const mock = await startMockBackend({ port: Number(process.env.PORT ?? 8788), demo });
  console.log(`Мок (ТОЛЬКО МОК, демо «${demo}», админ-PIN ${MOCK_ADMIN_PIN}): ${mock.url}`);
  console.log(`Площадь: http://127.0.0.1:5173/?backend=${mock.url}#k=${MOCK_SCREEN_KEY}`);
  console.log('PIN групп:', JSON.stringify(mock.groupPins));
}
