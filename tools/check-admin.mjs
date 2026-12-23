// Проверка админки в браузере: поднимает vite и мок-бэкенд (демо «middle», 10.12), открывает системный Chrome/Edge.
// Каждый сценарий получает свой мок и свой контекст браузера: сценарии меняют общее состояние.
// PIN в вывод не попадает. Запуск: npm run check:admin (OUT=папка — снимки экрана вкладок).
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
if (OUT) mkdirSync(OUT, { recursive: true });
/** Слова «Питомцев», которых в админке площади быть не должно. Кроме загрузки штата: она принимает снимок той игры. */
const PET_WORDS = /питом|кучк|аптечк|вылупл|яйц|скуча|погиб/i;
const PETS_ALLOWED = /снимок «Питомцев»/gi;
const TABS = ['results', 'payments', 'snow', 'import', 'staff', 'norms', 'purchases', 'grinch', 'screen', 'finale', 'pins'];
const failures = [];

// за файлами не следим: любая запись в папку проекта (хоть в work/) перезагружала бы страницу посреди сценария
const server = await createServer({ logLevel: 'error', server: { port: 0, watch: null } });
await server.listen();
const { port } = server.httpServer.address();
const base = `http://localhost:${port}/`;
const browser = await chromium.launch({ executablePath: browserPath });
const fx = await server.ssrLoadModule('/src/import/fixtures.ts');
const money = await server.ssrLoadModule('/src/engine/format.ts');

/** Свежий мок и контекст; ошибки консоли, страницы и сети становятся провалами сценария. */
async function scenario(name, fn, viewport = { width: 1280, height: 800 }, mockOptions = {}) {
  if (ONLY && !name.includes(ONLY)) return;
  const mock = await startMockBackend({ port: 0, demo: 'middle', ...mockOptions });
  const context = await browser.newContext({ viewport });
  const logs = [];
  const fail = (message) => failures.push(`${name}: ${message}`);
  const check = (ok, message) => { if (!ok) fail(message); };
  const page = await context.newPage();
  page.on('console', (m) => {
    logs.push(m.text());
    if (m.type() === 'error') fail(`console: ${m.text()}`);
  });
  page.on('pageerror', (e) => fail(`pageerror: ${e.message}`));
  page.on('requestfailed', (r) => fail(`request failed: ${r.url()}`));
  page.on('response', (r) => { if (r.status() >= 400) fail(`HTTP ${r.status()}: ${r.url()}`); });
  const url = `${base}admin.html?backend=${encodeURIComponent(mock.url)}`;
  try {
    await fn({ page, mock, check, fail, url });
    check(!logs.some((l) => l.includes(MOCK_ADMIN_PIN)), 'PIN попал в консоль');
  } catch (e) {
    fail(`сценарий прервался: ${e.message.split('\n')[0]}`);
  } finally {
    await context.close();
    await mock.close();
  }
  console.log(`${failures.some((f) => f.startsWith(`${name}:`)) ? '✗' : '✓'} ${name}`);
}

async function login(page, url, pin = MOCK_ADMIN_PIN) {
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.fill('form[data-login] input[type="password"]', pin);
  await page.click('form[data-login] button[type="submit"]');
}

/** Открывает вкладку и ждёт, пока панель перестанет показывать «Загрузка…». */
async function openTab(page, id) {
  await page.click(`[role="tab"][data-tab="${id}"]`);
  await page.waitForFunction((t) => {
    const p = document.querySelector('[role="tabpanel"]');
    return p?.dataset.tab === t && !p.textContent?.startsWith('Загрузка');
  }, id, { timeout: 20_000 });
}

const textOf = (page, selector) => page.$eval(selector, (e) => e.textContent ?? '').catch(() => '');
async function waitForText(page, selector, needle, timeout = 15_000) {
  await page.waitForFunction(([sel, text]) => [...document.querySelectorAll(sel)].some((e) => e.textContent?.includes(text)), [selector, needle], { timeout }).catch(() => {});
  return (await page.$$eval(selector, (es) => es.map((e) => e.textContent ?? '').join(' | ')).catch(() => ''));
}
/** Снимок мока с ключом экрана (по умолчанию — ключ мока). */
const snapshotOf = async (mock, key = MOCK_SCREEN_KEY) => (await fetch(`${mock.url}?k=${encodeURIComponent(key)}`)).json();
/** Ответ «Да» в окне вопроса: раньше 500 мс щелчок не засчитывается. */
async function answerYes(page) {
  const dialog = await page.waitForSelector('dialog.ask[open]', { timeout: 10_000 });
  await page.waitForTimeout(600);
  await (await dialog.$('[data-ask="yes"]')).click();
  // следующий вопрос может открыться сразу: ждём ухода именно этого окна
  await page.waitForFunction((el) => !el.isConnected, dialog, { timeout: 10_000 });
}
const upload = (page, id, name, mimeType, buffer) => page.setInputFiles(`input[data-file="${id}"]`, { name, mimeType, buffer: Buffer.from(buffer) });

try {
  await scenario('вход: поле PIN без name, чужой PIN — ошибка, свой — вкладки', async ({ page, check, url }) => {
    await page.goto(url, { waitUntil: 'networkidle' });
    const input = page.locator('form[data-login] input[type="password"]');
    check(await input.count() === 1, 'нет поля PIN');
    check(await input.getAttribute('name') === null, 'у поля PIN есть name');
    await login(page, url, '0000');
    const alert = await waitForText(page, 'form[data-login] [role="alert"]', ' ');
    check(alert.trim() !== '', 'чужой PIN без сообщения');
    await login(page, url);
    await page.waitForSelector('[role="tablist"]', { timeout: 20_000 });
    check(await page.locator('[role="tab"]').count() === TABS.length, 'не все вкладки на месте');
  });

  for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    await scenario(`вкладки ${viewport.width}px: открываются без ошибок, без слов «Питомцев», без прокрутки вбок`, async ({ page, check, url }) => {
      await login(page, url);
      await page.waitForSelector('[role="tablist"]', { timeout: 20_000 });
      const today = await textOf(page, 'section.today');
      check(today.includes('Сегодня 10.12'), `блок «Сегодня»: ${today.slice(0, 80)}`);
      check(today.includes('ёлка'), 'в «Сегодня» нет прогноза ёлки');
      for (const id of TABS) {
        await openTab(page, id);
        const text = await textOf(page, 'main, body');
        const pet = text.replace(PETS_ALLOWED, '').match(PET_WORDS);
        check(!pet, `вкладка ${id}: слово «${pet?.[0]}»`);
        const alert = await page.$$eval('[role="tabpanel"] [role="alert"]', (es) => es.filter((e) => e.checkVisibility()).map((e) => e.textContent?.trim() ?? '').filter(Boolean).join(' | '));
        check(alert === '', `вкладка ${id}: ${alert}`);
        const wide = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
        check(!wide, `вкладка ${id}: прокрутка вбок`);
        if (OUT) await page.screenshot({ path: `${OUT}/admin-${viewport.width}-${id}.png`, fullPage: true });
      }
    }, viewport);
  }

  await scenario('оплаты: число СР1 сохраняется, в журнале — координатор', async ({ page, check, url }) => {
    await login(page, url);
    await openTab(page, 'payments');
    const input = page.locator('input[data-pay="СР1"]');
    const before = Number(await input.inputValue());
    await input.fill(String(before + 2));
    await page.click('form.pay-form button[type="submit"]');
    const status = await waitForText(page, 'form.pay-form [role="status"]', 'Сохранено');
    check(status.includes('Сохранено') && status.includes('СР1'), `статус: ${status}`);
    await page.click('details.pay-journal summary');
    const log = await waitForText(page, '[data-pay-log] li', 'СР1');
    check(/СР1 · \+2 · координатор/.test(log), `журнал: ${log}`);
  });

  await scenario('оплаты: рубли дня и журнал (непонятную сумму сохранить нельзя)', async ({ page, check, url }) => {
    await login(page, url);
    await openTab(page, 'payments');
    const count = page.locator('input[data-pay="СР1"]');
    const rub = page.locator('input[data-pay-rub="СР1"]');
    const beforeCount = Number(await count.inputValue());
    const beforeKop = money.parseRub(await rub.inputValue());
    check(beforeKop !== null, `рубли в поле: ${await rub.inputValue()}`);
    await rub.fill('12 500');
    check(await page.locator('[data-pay-hint="СР1"]').isVisible(), 'нет подсказки у непонятной суммы');
    await page.click('form.pay-form button[type="submit"]');
    const refused = await waitForText(page, 'form.pay-form [role="status"]', 'целой строкой');
    check(refused.includes(`СР1: ${money.RUB_HINT}`), `отказ: ${refused}`);
    await count.fill(String(beforeCount + 1));
    await rub.fill('12500');
    await page.click('form.pay-form button[type="submit"]');
    const status = await waitForText(page, 'form.pay-form [role="status"]', 'Сохранено');
    check(status.includes('СР1'), `статус: ${status}`);
    await openTab(page, 'results');
    await openTab(page, 'payments');
    check(await page.locator('input[data-pay-rub="СР1"]').inputValue() === '12500', 'рубли не сохранились');
    await page.click('details.pay-journal summary');
    const top = await waitForText(page, '[data-pay-log] li', 'СР1');
    const diff = money.formatRub(1_250_000 - (beforeKop ?? 0));
    check(top.includes(`СР1 · +1 · ${diff} · координатор`), `журнал: ${top} (ждали разницу ${diff})`);
  });

  await scenario('Снегурочки: итоги недель — «Подвести неделю» после воскресенья, затем «подведена» и «Переподвести»', async ({ page, mock, check, url }) => {
    mock.backend.advance(Date.parse('2026-12-14T10:00:00+03:00') - mock.backend.now());
    await login(page, url);
    await openTab(page, 'snow');
    const state = (w) => page.textContent(`[data-week-state="${w}"]`).then((t) => (t ?? '').trim());
    check(await state('1') === 'ждёт файла за воскресенье', `неделя 1: ${await state('1')}`);
    check(await state('2') === 'идёт', `неделя 2: ${await state('2')}`);
    check(await page.locator('[data-close-week="2"]').count() === 0, 'идущую неделю можно подвести');
    await page.click('[data-close-week="1"]');
    await answerYes(page);
    await page.waitForFunction(() => /^подведена 14\.12 10:00 /.test(document.querySelector('[data-week-state="1"]')?.textContent ?? ''), null, { timeout: 15000 });
    // файла за воскресенье в моке нет: итог по кнопке — так и сказано
    check(/^подведена 14\.12 10:00 без файла за воскресенье \((файл до \d\d\.\d\d|файлов ещё не было)\), (победител|порог не взял)/.test(await state('1')), `неделя 1: ${await state('1')}`);
    check((await page.textContent('[data-close-week="1"]'))?.trim() === 'Переподвести неделю', 'кнопка не стала «Переподвести»');
    const s = await snapshotOf(mock);
    check(s.snow?.closed?.['1']?.at?.startsWith('2026-12-14T10:00'), `снимок: ${JSON.stringify(s.snow?.closed)}`);
  }, undefined, { realClock: false });

  await scenario('Снегурочки: таблица планов на всю ширину вкладки, без прокрутки внутри', async ({ page, check, url }) => {
    await login(page, url);
    await openTab(page, 'snow');
    const t = await page.evaluate(() => {
      const wrap = document.querySelector('.snow-form .table-wrap');
      const panel = document.querySelector('.snow-form').parentElement.getBoundingClientRect().width;
      return { wrap: wrap.clientWidth, scroll: wrap.scrollWidth, form: document.querySelector('.snow-form').getBoundingClientRect().width, panel };
    });
    check(t.scroll <= t.wrap + 1, `таблица прокручивается внутри: ${JSON.stringify(t)}`);
    check(t.form >= t.panel * 0.9, `форма планов узкая: ${JSON.stringify(t)}`);
  }, { width: 1920, height: 1080 });

  await scenario('Снегурочки: план и порог (непонятную сумму сохранить нельзя), факт недели с процентом', async ({ page, check, url }) => {
    await login(page, url);
    await openTab(page, 'snow');
    const plan = page.locator('input[data-snow-plan="1:СР1"]');
    const threshold = page.locator('input[data-snow-threshold="1"]');
    await plan.fill('345 678');
    await page.click('form.snow-form button[type="submit"]');
    const refused = await waitForText(page, 'form.snow-form [role="alert"]', 'целой строкой');
    check(refused.includes(`Неделя 1, СР1: ${money.RUB_HINT}`), `отказ: ${refused}`);
    await plan.fill('345678');
    await threshold.fill('60');
    await page.click('form.snow-form button[type="submit"]');
    await waitForText(page, 'form.snow-form [role="status"]', 'Сохранено');
    await openTab(page, 'results');
    await openTab(page, 'snow');
    check(await page.locator('input[data-snow-plan="1:СР1"]').inputValue() === '345678', 'план не сохранился');
    check(await page.locator('input[data-snow-threshold="1"]').inputValue() === '60', 'порог не сохранился');
    const fact = await page.locator('[data-snow-fact="1:СР1"]').textContent();
    const pct = Number(/· (\d+)%$/.exec(fact ?? '')?.[1]);
    check(/^факт .+₽ · \d+%$/.test(fact ?? '') && pct > 0, `факт: ${fact}`);
    await page.click('[data-show-lead-link]');
    const link = await page.locator('[data-lead-link] input').inputValue();
    check(/\/snegurochki\.html\?backend=[^#]+#k=.+$/.test(link), `ссылка для руководства: ${link}`);
  });

  await scenario('импорт оплат: бонус Академии 30 ₽ не засчитан, остальное загружено', async ({ page, check, url, mock }) => {
    await login(page, url);
    await openTab(page, 'import');
    const d = fx.serialOf('2026-12-09');
    const grid = fx.paymentsGrid([
      fx.paymentLine('NY-1', d, 'АП_НП_СР_Тверь_СР1_ГБ_УД', 'Тест Альфов', 4900),
      fx.paymentLine('NY-2', d, 'АП_НП_СР_Тверь_СР2_ГБ_УД', 'Тест Бетов', 30, 'Академия'),
      fx.paymentLine('NY-3', d, 'АП_НП_СР_Тверь_СР2_ГБ_УД', 'Тест Бетов', 31, 'Академия'),
    ]);
    await upload(page, 'payments', 'оплаты.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', fx.toXlsx({ Лист1: grid }));
    const report = await waitForText(page, '[data-report="payments"]', 'Не засчитано');
    check(report.includes('Не засчитано в файле: 1 (бонус Академии 30 ₽ — 1)'), `разбор: ${report.slice(0, 200)}`);
    check(report.includes('Оплат к загрузке: 2'), `к загрузке: ${report.slice(0, 200)}`);
    check(report.includes('Рубли по группам: СР1 4\u00a0900\u00a0₽ · СР2 31\u00a0₽'), `рубли: ${report.slice(0, 300)}`);
    await page.click('[data-confirm="payments"]');
    const done = await waitForText(page, '[data-report="payments"]', 'Загружено оплат');
    check(done.includes('Загружено оплат: 2'), `итог: ${done.slice(0, 200)}`);
    const snap = await (await fetch(`${mock.url}?k=${MOCK_SCREEN_KEY}`)).json();
    const invoices = (snap.payments ?? []).map((p) => p.invoice);
    check(invoices.includes('NY-1') && invoices.includes('NY-3') && !invoices.includes('NY-2'), `в снимке: ${invoices.filter((i) => i.startsWith('NY')).join(',')}`);
  });

  await scenario('файл с непонятной суммой: загрузить нельзя, строка названа', async ({ page, check, url }) => {
    await login(page, url);
    await openTab(page, 'import');
    const d = fx.serialOf('2026-12-09');
    const grid = fx.paymentsGrid([
      fx.paymentLine('NB-1', d, 'АП_НП_СР_Тверь_СР1_ГБ_УД', 'Тест Альфов', 4900),
      fx.paymentLine('NB-2', d, 'АП_НП_СР_Тверь_СР1_ГБ_УД', 'Тест Альфов', '12 500'),
    ]);
    await upload(page, 'payments', 'оплаты.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', fx.toXlsx({ Лист1: grid }));
    const report = await waitForText(page, '[data-report="payments"]', 'Загрузить нельзя');
    check(report.includes('в строке 5 «Сумма» непонятная') && report.includes('целой строкой'), `разбор: ${report.slice(0, 300)}`);
    check(await page.locator('[data-confirm="payments"]').count() === 0, 'есть кнопка «Загрузить»');
  });

  await scenario('штат из JSON: отсутствие записывается новому сотруднику', async ({ page, check, url, mock }) => {
    await login(page, url);
    await openTab(page, 'staff');
    const json = JSON.stringify([{ name: 'Тест Новогодний', group: 'СР2', baseLevel: 'rookie1', hireDate: '2026-12-01', absences: [{ kind: 'vacation', from: '2026-12-14', to: '2026-12-18' }] }]);
    await upload(page, 'staff', 'штат.json', 'application/json', new TextEncoder().encode(json));
    const report = await waitForText(page, '[data-report="staff"]', 'отсутствий');
    check(report.includes('новых: 1') && report.includes('отсутствий: 1'), `разбор: ${report}`);
    await page.click('[data-confirm="staff"]');
    const done = await waitForText(page, '[data-report="staff"]', 'отсутствий записано');
    check(done.includes('Добавлено: 1') && done.includes('отсутствий записано: 1'), `итог: ${done}`);
    const snap = await (await fetch(`${mock.url}?k=${MOCK_SCREEN_KEY}`)).json();
    const id = snap.staff?.find((e) => e.name === 'Тест Новогодний')?.id;
    check(Boolean(id) && snap.absences?.some((a) => a.employeeId === id && a.kind === 'vacation' && a.from === '2026-12-14' && a.to === '2026-12-18'), 'в снимке нет отсутствия');
  });

  await scenario('штат из снимка «Питомцев»: уволенные до старта — с датой увольнения', async ({ page, check, url, mock }) => {
    await login(page, url);
    await openTab(page, 'staff');
    const pet = (id, name, over = {}) => ({ id, name, shortName: name, group: 'СР6', hireDate: null, fireDate: null, baseLevel: 'experienced', hiddenFromRating: false, transfers: [], paymentPlan: 6, ...over });
    const pets = { ok: true, staff: [pet('p1', 'Тест Питомцев'), pet('p2', 'Тест Ушедший', { fireDate: '2026-11-10' })], absences: [] };
    await upload(page, 'staff', 'питомцы.json', 'application/json', new TextEncoder().encode(JSON.stringify(pets)));
    const report = await waitForText(page, '[data-report="staff"]', 'отсутствий');
    check(report.includes('работают — 1; уволены до 01.12.2026 — 1') && report.includes('Записей: 2') && report.includes('новых: 2'), `разбор: ${report}`);
    await page.click('[data-confirm="staff"]');
    await waitForText(page, '[data-report="staff"]', 'отсутствий записано');
    const snap = await (await fetch(`${mock.url}?k=${MOCK_SCREEN_KEY}`)).json();
    const added = snap.staff?.find((e) => e.name === 'Тест Питомцев');
    const gone = snap.staff?.find((e) => e.name === 'Тест Ушедший');
    check(Boolean(added) && added.paymentPlan == null && !added.fireDate && gone?.fireDate === '2026-11-10', 'в снимке не тот штат');
  });

  await scenario('планы из служебки: не тот месяц — только даты; декабрь — планы пишутся тем, кто в штате', async ({ page, check, url, mock }) => {
    const before = await snapshotOf(mock);
    const [a, b] = before.staff.filter((e) => !e.fireDate);
    const memo = (month) => fx.toXlsx({ Лист1: [
      ['Служебная записка'],
      [`Прошу утвердить плановые показатели на период с 01 по 30 ${month} 2026 года`],
      ['Группа', '', 'Дата приема', 'Стаж, мес.', 'Стаж', 'План, шт.', 'План, руб.'],
      [`ОП_Тверь_${a.group}_Проверка`, '', '', '', '', 40, 0],
      [1, a.name, fx.serialOf('2025-03-03'), 20, '6+', 4.5, 0],
      [2, 'Вакансия', '', '', '', 2, 0],
      [3, 'Незнакомов Тест Тестович', fx.serialOf('2025-03-03'), 20, '6+', 6, 0],
      [`ОП_Тверь_${b.group}_Проверка`, '', '', '', '', 40, 0],
      [1, b.name, '', 20, '6+', 3, 0],
    ] });
    const xlsxType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    await login(page, url);
    await openTab(page, 'staff');
    await upload(page, 'memo', 'служебка.xlsx', xlsxType, memo('ноября'));
    await page.waitForSelector('[data-memo-month]');
    check(await page.isDisabled('[data-confirm="memo"]'), 'ноябрьские планы можно записать без галочки');
    await upload(page, 'memo', 'служебка.xlsx', xlsxType, memo('декабря'));
    const report = await waitForText(page, '[data-report="memo"]', 'Нашли в штате');
    check(report.includes('Нашли в штате: 2') && report.includes('Вакансий: 1; с планом — 1') && report.includes('Нет в штате — не записываем: 1'), `разбор: ${report.slice(0, 300)}`);
    check(!(await page.$('[data-memo-month]')), 'декабрь назван не тем месяцем');
    if (OUT) {
      await page.$$eval('[data-memo] details', (ds) => ds.forEach((d) => { d.open = true; }));
      await (await page.$('[data-memo]')).screenshot({ path: `${OUT}/admin-memo.png` });
    }
    await page.click('[data-confirm="memo"]');
    const done = await waitForText(page, '[data-report="memo"]', 'Записано');
    check(done.includes('вакансий добавлено: 1') && !done.includes('Внимание'), `итог: ${done}`);
    const after = await snapshotOf(mock);
    check(after.staff.length === before.staff.length + 1, `штат: ${before.staff.length} → ${after.staff.length} (ждём +1 вакансию)`);
    const vac = after.staff.find((e) => e.name === `Вакансия ${a.group}-1`);
    check(vac?.paymentPlan === 2 && vac?.hiddenFromRating === true, `вакансия: ${JSON.stringify(vac)}`);
    const other = before.staff.filter((e) => !e.fireDate && e.id !== a.id && e.id !== b.id)[0];
    check(after.staff.find((e) => e.id === other.id)?.paymentPlan === 0, 'кого нет в служебке — план не 0');
    const plans = [a, b].map((x) => after.staff.find((e) => e.id === x.id)?.paymentPlan);
    check(plans[0] === 4.5 && plans[1] === 3, `планы в снимке: ${plans.join(', ')}`);
    const bulkPlan = await page.inputValue(`[data-bulk-plan="${a.id}"]`);
    check(bulkPlan === '4.5', `таблица не перерисована: ${bulkPlan}`);
  });

  await scenario('покупки: отмена только с причиной, причина не уходит в публичный снимок; выдача −5 показывает «станет»', async ({ page, check, url, mock }) => {
    await login(page, url);
    await openTab(page, 'purchases');
    const first = page.locator('[data-cancel-open]').first();
    check(await first.count() === 1, 'нет покупок с кнопкой отмены');
    const id = Number(await first.getAttribute('data-cancel-open'));
    await first.click();
    await page.click(`form[data-cancel="${id}"] button[type="submit"]`);
    check((await waitForText(page, '[data-alert="cancel"]', 'причину')).includes('Напишите причину'), 'отмена без причины прошла');
    check(!(await page.$('dialog.ask[open]')), 'без причины открылся вопрос');
    const reason = 'Проверка отмены Q7Z';
    await page.fill(`input[data-cancel-reason="${id}"]`, reason);
    await page.click(`form[data-cancel="${id}"] button[type="submit"]`);
    await page.waitForSelector('dialog.ask[open]');
    await page.click('dialog.ask [data-ask="yes"]'); // сразу — не засчитывается
    check(Boolean(await page.$('dialog.ask[open]')), 'ранний щелчок «Да» засчитался');
    await page.waitForTimeout(600);
    await page.click('dialog.ask [data-ask="yes"]');
    const st = await waitForText(page, '[data-status="cancel"]', 'отменена');
    check(st.includes(`Покупка №${id} отменена`), `отмена: ${st}`);
    check((await textOf(page, `li[data-purchase="${id}"] .note`)).includes(reason), 'в журнале нет причины');
    const pub = await snapshotOf(mock);
    check(pub.purchases.find((x) => x.id === id)?.cancelledAt, 'в снимке покупка не отменена');
    check(!JSON.stringify(pub).includes(reason), 'причина отмены попала в публичный снимок');

    await page.selectOption('[data-grant="group"]', 'СР2');
    await page.selectOption('[data-grant="kind"]', 'flakes');
    await page.fill('[data-grant="delta"]', '-5');
    await page.fill('[data-grant="reason"]', 'Проверка выдачи W3');
    const preview = await textOf(page, '[data-grant-preview]');
    check(/^Станет: СР2: снежинки \S+ → \S+/.test(preview), `станет: ${preview}`);
    await page.click('form[data-grant-form] button[type="submit"]');
    await answerYes(page);
    check((await waitForText(page, '[data-status="grant"]', 'Готово')).includes('Готово'), 'выдача не записалась');
    const after = await snapshotOf(mock);
    check(after.grants.some((g) => g.group === 'СР2' && g.kind === 'flakes' && g.delta === -5), 'в снимке нет выдачи');
    check(!JSON.stringify(after).includes('Проверка выдачи W3'), 'причина выдачи попала в публичный снимок');
  });

  await scenario('переезд в комнаты (решение 02.12): старая вещь, которой не хватило места, помечена в журнале; после отмены пометки нет', async ({ page, check, url, mock }) => {
    const snap = await snapshotOf(mock);
    const [a, b] = snap.purchases.filter((p) => p.group === 'СР2' && p.shop === 'attic' && (p.item === 207 || p.item === 212)).sort((x, y) => x.id - y.id);
    check(a?.item === 207 && b?.item === 212, `старые вещи на моке: ${JSON.stringify([a?.item, b?.item])}`);
    await login(page, url);
    await openTab(page, 'purchases');
    await page.selectOption('[data-purchases-filter]', 'СР2');
    const older = await textOf(page, `li[data-purchase="${a.id}"]`);
    check(older.includes(`в комнате не видна: место «Свет» заняла №${b.id} — отмените, валюта вернётся`), `у прежней нет пометки: ${older}`);
    check(!(await textOf(page, `li[data-purchase="${b.id}"]`)).includes('в комнате не видна'), 'пометка у оставшейся вещи');
    if (OUT) await page.screenshot({ path: `${OUT}/admin-old-things.png`, fullPage: true });
    await page.click(`[data-cancel-open="${a.id}"]`);
    await page.fill(`input[data-cancel-reason="${a.id}"]`, 'переезд в комнату: место занято');
    await page.click(`form[data-cancel="${a.id}"] button[type="submit"]`);
    await answerYes(page);
    check((await waitForText(page, '[data-status="cancel"]', 'отменена')).includes(`Покупка №${a.id} отменена`), 'отмена старой вещи не прошла');
    check(!(await textOf(page, `li[data-purchase="${a.id}"]`)).includes('в комнате не видна'), 'после отмены пометка осталась');
    check((await snapshotOf(mock)).purchases.find((x) => x.id === a.id)?.cancelledAt, 'в снимке старая вещь не отменена');
  }, undefined, { extraPurchases: [{ group: 'СР2', shop: 'attic', item: 207 }, { group: 'СР2', shop: 'attic', item: 212 }] });

  await scenario('игрушка дня: замена на завтра видна в снимке; купленную сегодня заменить нельзя', async ({ page, check, url, mock }) => {
    await login(page, url);
    await openTab(page, 'purchases');
    const rows = await page.$$eval('[data-toy-day]', (es) => es.map((e) => e.textContent ?? ''));
    check(rows.length === 2 && rows[0].includes('Сегодня') && rows[1].includes('Завтра'), `строки игрушки дня: ${rows.join(' | ')}`);
    check(rows[0].includes('в продаже до 18:00'), `сегодня: ${rows[0]}`);
    const before = await snapshotOf(mock);
    const tomorrow = (await page.$$eval('[data-toy-day]', (es) => es.map((e) => e.dataset.toyDay)))[1];
    const current = Number(await page.$eval(`select[data-toy-pick="${tomorrow}"]`, (s) => s.value));
    const next = [501, 502, 503, 504, 505, 506, 507, 508].find((c) => c !== current);
    await page.selectOption(`select[data-toy-pick="${tomorrow}"]`, String(next));
    await page.click(`button[data-toy-save="${tomorrow}"]`);
    await answerYes(page);
    check((await waitForText(page, '[data-status="toy-day"]', 'Готово')).includes('Готово'), 'замена не записалась');
    const after = await snapshotOf(mock);
    check(after.toyOfDay?.[tomorrow] === next, `в снимке на ${tomorrow}: ${JSON.stringify(after.toyOfDay)}`);
    check(after.version > before.version, 'версия снимка не выросла');
    // сегодняшнюю покупает СР1 — после этого у сегодняшней строки нет выбора
    const today = after.serverNow.slice(0, 10);
    const item = (await snapshotOf(mock)).toyOfDay?.[today] ?? Number(await page.$eval(`select[data-toy-pick="${today}"]`, (s) => s.value));
    const used = new Set(after.purchases.filter((p) => p.shop === 'tree' && p.cancelledAt === null).map((p) => p.slot));
    const free = Array.from({ length: 66 }, (_, i) => 66 - i).find((n) => !used.has(n));
    await fetch(mock.url, { method: 'POST', headers: { 'content-type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'grant', pin: MOCK_ADMIN_PIN, group: 'СР1', kind: 'coins', delta: 30, reason: 'проверка игрушки дня', ref: 'check-toy-grant' }) });
    const bought = await (await fetch(mock.url, { method: 'POST', headers: { 'content-type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'buy', group: 'СР1', groupPin: mock.groupPins['СР1'], shop: 'tree', item, slot: free, ref: 'check-toy-buy' }) })).json();
    check(bought.ok === true, `покупка игрушки дня на моке: ${bought.error}`);
    await openTab(page, 'results');
    await openTab(page, 'purchases');
    const todayRow = await textOf(page, `[data-toy-day="${today}"]`);
    check(todayRow.includes('купила СР1'), `сегодня после покупки: ${todayRow}`);
    check(!(await page.$(`select[data-toy-pick="${today}"]`)), 'купленную игрушку дня можно заменить');
  });

  await scenario('Гринч: тишина 29 и 481 — отказ, 30 и 480 — сохраняются; кнопка «Украсть»', async ({ page, check, url, mock }) => {
    await login(page, url);
    await openTab(page, 'grinch');
    const save = async (v) => {
      await page.fill('[data-grinch-quiet]', String(v));
      await page.click('form[data-grinch-settings] button[type="submit"]');
    };
    for (const bad of [29, 481]) {
      await save(bad);
      check((await waitForText(page, '[data-alert="grinch"]', 'Тишина')).includes('от 30 до 480'), `тишина ${bad} принята`);
    }
    for (const ok of [30, 480]) {
      await save(ok);
      await waitForText(page, '[data-status="grinch"]', 'сохранены');
      check((await snapshotOf(mock)).grinch.quietMin === ok, `тишина ${ok} не сохранилась`);
    }
    await page.click('[data-grinch="steal"]');
    await waitForText(page, '[data-status="grinch"]', 'отправлено');
    check((await snapshotOf(mock)).grinch.commands.at(-1)?.kind === 'steal', 'команда «Украсть» не дошла');
    await page.selectOption('[data-snowball-group]', 'СР6');
    await page.click('[data-snowball]');
    await waitForText(page, '[data-status="grinch"]', 'Снежок');
    check((await snapshotOf(mock)).commands.some((c) => c.kind === 'snowball' && c.group === 'СР6'), 'снежок не дошёл');
  });

  await scenario('экран: салют, ссылка с ключом, новый ключ — старый не читает, админка работает', async ({ page, check, url, mock }) => {
    await login(page, url);
    await openTab(page, 'screen');
    await page.click('[data-screen="salute"]');
    await waitForText(page, '[data-status="screen"]', 'Салют');
    check((await snapshotOf(mock)).commands.some((c) => c.kind === 'salute'), 'салют не дошёл');
    await page.click('[data-show-link]');
    const link = await page.inputValue('[data-screen-link] input');
    check(link.endsWith(`#k=${MOCK_SCREEN_KEY}`) && !link.includes('admin.html'), 'ссылка экрана не та');
    await page.click('[data-new-key]');
    await answerYes(page);
    await page.waitForFunction((old) => {
      const v = document.querySelector('[data-screen-link] input')?.value ?? '';
      return v.includes('#k=') && !v.endsWith(old);
    }, MOCK_SCREEN_KEY, { timeout: 15_000 });
    const fresh = decodeURIComponent((await page.inputValue('[data-screen-link] input')).split('#k=')[1] ?? '');
    check((await snapshotOf(mock)).error === 'key', 'старый ключ всё ещё читает снимок');
    check(Array.isArray((await snapshotOf(mock, fresh)).staff), 'новый ключ не читает снимок');
    for (const id of TABS) {
      await openTab(page, id);
      const alert = await page.$$eval('[role="tabpanel"] [role="alert"]', (es) => es.filter((e) => e.checkVisibility()).map((e) => e.textContent?.trim() ?? '').filter(Boolean).join(' | '));
      check(alert === '', `после смены ключа вкладка ${id}: ${alert}`);
    }
  });

  await scenario('пульт часового показа (03.12): настройки сохраняются, ошибка часов видна, кнопка запуска уходит на экраны', async ({ page, check, url, mock }) => {
    await login(page, url);
    await openTab(page, 'screen');
    await page.waitForSelector('[data-show-form]');
    await page.uncheck('[data-show="tour"]');
    await page.fill('[data-show="from"]', '11');
    await page.fill('[data-show="to"]', '17');
    await page.fill('[data-show="roomSec"]', '30');
    await page.click('[data-show-form] button[type="submit"]');
    check((await waitForText(page, '[data-status="show"]', 'Сохранено')).includes('Сохранено'), 'настройки показа не сохранились');
    const show = (await snapshotOf(mock)).show;
    check(show?.tour === false && show.from === 11 && show.to === 17 && show.roomSec === 30 && show.rooms === true, `в снимке: ${JSON.stringify(show)}`);
    await page.fill('[data-show="from"]', '17');
    await page.click('[data-show-form] button[type="submit"]');
    check((await waitForText(page, '[data-alert="show"]', 'позже')).includes('Час «до» должен быть позже часа «с»'), 'нет ошибки часов');
    check((await snapshotOf(mock)).show?.from === 11, 'неверные часы ушли на сервер');
    await page.click('[data-screen="showTour"]');
    check((await waitForText(page, '[data-status="show"]', 'отправлено')).includes('Только облёт ёлки: отправлено'), 'кнопка облёта не отправила');
    check((await snapshotOf(mock)).commands.some((c) => c.kind === 'showTour'), 'в снимке нет команды облёта');
  });

  await scenario('финал: дата позже импорта не проходит; провести (два вопроса) — покупка отклонена; отменить — снова можно', async ({ page, check, url, mock }) => {
    await login(page, url);
    await openTab(page, 'finale');
    const through = (await snapshotOf(mock)).paymentsImportedThrough;
    check(await page.inputValue('[data-finale-cutoff]') === through, 'по умолчанию не дата последней загрузки');
    await page.fill('[data-finale-cutoff]', '2026-12-29');
    check((await textOf(page, '[data-finale-preview]')).includes('Не позже последней загрузки оплат'), 'дата позже импорта принята');
    check(await page.isDisabled('[data-finale-run]'), 'кнопка финала активна при плохой дате');
    await page.fill('[data-finale-cutoff]', through);
    const preview = await textOf(page, '[data-finale-preview]');
    check(/Звезд/.test(preview) && /Лучший план — /.test(preview), `предпросмотр: ${preview.slice(0, 160)}`);
    await page.click('[data-finale-run]');
    await answerYes(page);
    await answerYes(page);
    await waitForText(page, '[data-status="finale"]', 'проведён');
    check((await snapshotOf(mock)).finale?.cutoff === through, 'финал не записан');
    const buy = await (await fetch(mock.url, {
      method: 'POST', headers: { 'content-type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'buy', group: 'СР1', groupPin: mock.groupPins['СР1'], shop: 'gift', item: 101, ref: 'check-after-finale' }),
    })).json();
    check(buy.error === 'finished', `покупка после финала: ${JSON.stringify(buy)}`);
    await page.click('[data-finale-clear]');
    await answerYes(page);
    await waitForText(page, '[data-status="finale"]', 'отменён');
    check((await snapshotOf(mock)).finale === null, 'финал не отменён');
    // после отмены лавка открыта: монет на подарок выдаём на моке и покупаем
    const post = async (body) => (await fetch(mock.url, { method: 'POST', headers: { 'content-type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) })).json();
    const granted = await post({ action: 'grant', pin: MOCK_ADMIN_PIN, group: 'СР1', kind: 'coins', delta: 50, reason: 'проверка лавки', ref: 'check-grant-after-clear' });
    check(granted.ok === true, `выдача на моке: ${granted.error}`);
    const again = await post({ action: 'buy', group: 'СР1', groupPin: mock.groupPins['СР1'], shop: 'gift', item: 101, ref: 'check-after-clear' });
    check(again.ok === true, `покупка после отмены финала: ${again.error}`);
  });

  await scenario('финал: фраза — сохраняется на сервере; 221 знак — ошибка, не сохраняется', async ({ page, check, url, mock }) => {
    await login(page, url);
    await openTab(page, 'finale');
    check((await page.getAttribute('[data-finale-text]', 'placeholder') ?? '').startsWith('Спасибо вам за этот год!'), 'подсказка — не фраза по умолчанию');
    await page.fill('[data-finale-text]', 'Спасибо за год!\nДо встречи!');
    await page.click('[data-finale-text-save]');
    await waitForText(page, '[data-status="finale-text"]', 'сохранена');
    check((await snapshotOf(mock)).finaleText === 'Спасибо за год!\nДо встречи!', `в снимке: ${(await snapshotOf(mock)).finaleText}`);
    await page.fill('[data-finale-text]', 'я'.repeat(221));
    check((await textOf(page, '[data-alert="finale-text"]')).includes('Не длиннее 220 знаков'), 'нет ошибки длины');
    check(await page.isDisabled('[data-finale-text-save]'), 'кнопка сохранения активна при длинной фразе');
    check((await snapshotOf(mock)).finaleText === 'Спасибо за год!\nДо встречи!', 'длинная фраза ушла на сервер');
  });

  await scenario('финал: «Репетиция финала» — окно площади с черновиком фразы (несохранённым)', async ({ page, check, url, mock }) => {
    await login(page, url);
    await openTab(page, 'finale');
    await page.fill('[data-finale-text]', 'Черновик, не сохранён');
    const [popup] = await Promise.all([page.context().waitForEvent('page'), page.click('[data-finale-preview-open]')]);
    await popup.waitForLoadState('load');
    check(new URL(popup.url()).searchParams.get('preview') === 'finale', `окно: ${popup.url()}`);
    await popup.waitForFunction(() => window.__square?.prev?.snapshot.finale, null, { timeout: 30_000 });
    check(await popup.evaluate(() => window.__square.prev.snapshot.finaleText) === 'Черновик, не сохранён', 'в окне не черновик');
    check((await snapshotOf(mock)).finaleText == null, 'черновик ушёл на сервер');
    check((await snapshotOf(mock)).finale === null, 'предпросмотр провёл финал на сервере');
  });

  await scenario('финал: образы людей — по умолчанию первые, выбор сохраняется на сервере; предпросмотр — с несохранённым выбором', async ({ page, check, url, mock }) => {
    await login(page, url);
    await openTab(page, 'finale');
    const checked = () => page.evaluate(() => [...document.querySelectorAll('[data-finale-look]:checked')].map((e) => e.getAttribute('data-finale-look')).join(','));
    check(await checked() === 'organizer-1,sales-1,product-1', `по умолчанию: ${await checked()}`);
    check(await page.locator('[data-finale-look-role]').count() === 3, 'не три роли');
    const legends = await page.evaluate(() => [...document.querySelectorAll('[data-finale-look-role] legend')].map((e) => e.textContent).join(','));
    check(legends === 'Организатор,Директор по продажам,Продукт', `подписи — роли: ${legends}`);
    await page.check('[data-finale-look="sales-2"]');
    await page.check('[data-finale-look="organizer-2"]');
    if (OUT) await page.locator('.looks').screenshot({ path: `${OUT}/admin-finale-looks.png` });
    await page.click('[data-finale-look-save]');
    await waitForText(page, '[data-status="finale-look"]', 'сохранены');
    check(JSON.stringify((await snapshotOf(mock)).finaleLook) === JSON.stringify({ organizer: 2, sales: 2, product: 1 }), `в снимке: ${JSON.stringify((await snapshotOf(mock)).finaleLook)}`);
    // несохранённый выбор — в окно предпросмотра, на сервер не уходит
    await page.check('[data-finale-look="product-2"]');
    const [popup] = await Promise.all([page.context().waitForEvent('page'), page.click('[data-finale-preview-open]')]);
    await popup.waitForLoadState('load');
    await popup.waitForFunction(() => window.__square?.prev?.snapshot.finale, null, { timeout: 30_000 });
    check(JSON.stringify(await popup.evaluate(() => window.__square.prev.snapshot.finaleLook)) === JSON.stringify({ organizer: 2, sales: 2, product: 2 }), 'в окне не выбор из полей');
    check((await snapshotOf(mock)).finaleLook.product === 1, 'несохранённый выбор ушёл на сервер');
  });

  await scenario('финал: генеральный директор — фраза и наряд сохраняются; подсказка о плане; 161 знак — ошибка; репетиция — с черновиком', async ({ page, check, url, mock }) => {
    await login(page, url);
    await openTab(page, 'finale');
    const hint = () => textOf(page, '[data-director-hint]');
    const saved = async () => JSON.stringify((await snapshotOf(mock)).finaleDirector);
    check(await page.getAttribute('[data-director-text]', 'placeholder') === 'Поздравляю с выполнением плана, ребята!\nВы большие молодцы!', 'подсказка — не фраза по умолчанию');
    check(await page.isChecked('[data-director-look="1"]'), 'по умолчанию не первый наряд');
    check((await textOf(page, '[data-director]')).includes('Шуба') && (await textOf(page, '[data-director]')).includes('Худи'), 'наряды без подписей');
    // пустое поле — на экране фраза по умолчанию, она о плане: у мока план филиала меньше 100 %
    check(/План филиала сейчас [\d,]+ %/.test(await hint()), `нет подсказки о плане: «${await hint()}»`);
    await page.fill('[data-director-text]', 'Вы большие молодцы!');
    check(await hint() === '', `лишняя подсказка: «${await hint()}»`);
    await page.check('[data-director-look="2"]');
    if (OUT) await page.locator('[data-director]').screenshot({ path: `${OUT}/admin-finale-director.png` });
    await page.click('[data-director-save]');
    await waitForText(page, '[data-status="director"]', 'сохранено');
    check(await saved() === JSON.stringify({ text: 'Вы большие молодцы!', look: 2 }), `в снимке: ${await saved()}`);
    await page.fill('[data-director-text]', 'я'.repeat(161));
    check((await textOf(page, '[data-alert="director"]')).includes('Не длиннее 160 знаков'), 'нет ошибки длины');
    check(await page.isDisabled('[data-director-save]'), 'кнопка сохранения активна при длинной фразе');
    // черновик — в окно репетиции, на сервер не уходит
    await page.fill('[data-director-text]', 'Черновик директора');
    await page.check('[data-director-look="1"]');
    const [popup] = await Promise.all([page.context().waitForEvent('page'), page.click('[data-finale-preview-open]')]);
    await popup.waitForLoadState('load');
    await popup.waitForFunction(() => window.__square?.prev?.snapshot.finale, null, { timeout: 30_000 });
    check(JSON.stringify(await popup.evaluate(() => window.__square.prev.snapshot.finaleDirector)) === JSON.stringify({ text: 'Черновик директора', look: 1 }), 'в окне не черновик');
    check(await saved() === JSON.stringify({ text: 'Вы большие молодцы!', look: 2 }), 'черновик ушёл на сервер');
    // после перезагрузки страницы — то, что сохранено
    await page.reload();
    await login(page, url);
    await openTab(page, 'finale');
    check(await page.inputValue('[data-director-text]') === 'Вы большие молодцы!' && await page.isChecked('[data-director-look="2"]'), 'после перезагрузки поля не те');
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
console.log('\ncheck:admin — всё зелёное');
