// Проверка страницы РГ в браузере: поднимает vite и мок-бэкенд (демо «middle», 10.12, 16:40), открывает системный Chrome/Edge.
// Каждый сценарий получает свой мок: сценарии покупают. PIN групп — тестовые PIN мока, в вывод не попадают.
// Запуск: npm run check:rg (OUT=папка — снимки экрана).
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
if (OUT) mkdirSync(OUT, { recursive: true });
const PHONE = { width: 390, height: 844 };
const LAPTOP = { width: 1366, height: 768 };
const failures = [];

// за файлами не следим: любая запись в папку проекта (хоть в work/) перезагружала бы страницу посреди сценария
const server = await createServer({ logLevel: 'error', server: { port: 0, watch: null } });
await server.listen();
const { port } = server.httpServer.address();
const base = `http://localhost:${port}/`;
const browser = await chromium.launch({ executablePath: browserPath });
const { CATALOG, DAY_POOL } = await server.ssrLoadModule('/src/engine/catalog.ts');
const { RUB_HINT } = await server.ssrLoadModule('/src/engine/format.ts');

async function post(mock, body) {
  const r = await fetch(mock.url, { method: 'POST', headers: { 'content-type': 'text/plain' }, body: JSON.stringify(body) });
  return r.json();
}
async function grant(mock, group, delta, kind = 'coins') {
  const r = await post(mock, { action: 'grant', pin: MOCK_ADMIN_PIN, group, kind, delta, reason: 'проверка лавки РГ', ref: `check-rg-${group}-${Date.now()}` });
  if (!r.ok) throw new Error(`выдача на моке: ${r.error}`);
}

/** Вход РГ группы в своём контексте; ошибки консоли, страницы и сети становятся провалами сценария. */
async function login(name, mock, group, viewport, fail, query = '', tolerate = null) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !(tolerate && tolerate.test(m.text()))) fail(`${group} console: ${m.text()}`); });
  page.on('pageerror', (e) => fail(`${group} pageerror: ${e.message}`));
  page.on('response', (r) => { if (r.status() >= 400) fail(`${group} HTTP ${r.status()}: ${r.url()}`); });
  await page.goto(`${base}rg.html?backend=${encodeURIComponent(mock.url)}${query}`);
  await page.selectOption('select', group);
  await page.fill('input[type=password]', mock.groupPins[group]);
  await page.click('button[type=submit]');
  await page.waitForSelector('.wallet', { timeout: 30000 });
  await page.waitForSelector('.slot', { timeout: 30000 });
  return { context, page };
}

async function scenario(name, fn, mockOpts = {}) {
  if (process.env.ONLY && !new RegExp(process.env.ONLY).test(name)) return; // ONLY=часть имени — только эти сценарии
  const mock = await startMockBackend({ port: 0, demo: 'middle', ...mockOpts });
  const contexts = [];
  const fail = (message) => failures.push(`${name}: ${message}`);
  const check = (ok, message) => { if (!ok) fail(message); };
  const open = async (group, viewport, query = '', tolerate = null) => {
    const r = await login(name, mock, group, viewport, fail, query, tolerate);
    contexts.push(r.context);
    return r.page;
  };
  try {
    await fn({ mock, check, fail, open });
  } catch (e) {
    fail(`сценарий прервался: ${e.message.split('\n')[0]}`);
  } finally {
    for (const c of contexts) await c.close();
    await mock.close();
  }
  console.log(`${failures.some((f) => f.startsWith(`${name}:`)) ? '✗' : '✓'} ${name}`);
}

/** Нажимает кнопку покупки, ждёт окно вопроса и возвращает его текст (окно остаётся открытым). */
async function askOf(page, button) {
  await page.locator(button).first().click();
  await page.waitForSelector('dialog.ask[open]');
  return (await page.textContent('dialog.ask p')).trim();
}
async function confirm(page) {
  await page.waitForTimeout(600); // кнопка «да» оживает через 500 мс
  await page.click('dialog.ask button.primary');
}
const dayText = (page) => page.locator('.day').first().textContent();
/** Карточки ярусов лавки игрушек (не подарки и не домики). */
const TIER = '.panel:has(.tree-pick) > .cards .card';
const snapshotOf = async (mock) => (await fetch(`${mock.url}?k=${encodeURIComponent(MOCK_SCREEN_KEY)}`)).json();

for (const [tag, viewport] of [['телефон', PHONE], ['ноутбук', LAPTOP]]) {
  await scenario(`лавка РГ (${tag}): серия своей группы, игрушка дня с запиской, редкая`, async ({ mock, check, open }) => {
    await grant(mock, 'СР1', 60);
    const page = await open('СР1', viewport);

    // серия: в карточках яруса только своя серия, со значком
    const names = await page.locator(`${TIER} .name`).allTextContents();
    const foreign = CATALOG.filter((i) => i.kind === 'series' && i.group !== 'СР1').map((i) => i.name);
    const own = CATALOG.filter((i) => i.kind === 'series' && i.group === 'СР1').map((i) => i.name);
    check(!names.some((n) => foreign.includes(n)), `в лавке чужая серия: ${names.filter((n) => foreign.includes(n))}`);
    check(names.some((n) => own.includes(n)), `в лавке нет своей серии: ${names.join(', ')}`);
    check((await page.locator(`${TIER}.series .badge`).first().textContent()) === 'серия', 'нет значка «серия»');

    // игрушка дня и редкая — отдельными блоками
    check((await dayText(page)).includes('Игрушка дня у Круэллы'), 'нет блока игрушки дня');
    check(await page.locator('.day .card.day').count() === 1, 'нет карточки игрушки дня');
    check((await page.locator('.card.rare .badge').textContent()) === 'редкая', 'нет карточки редкой');

    // записка видна только с выбранным сотрудником
    const memo = page.locator('input[aria-label="Записка к игрушке"]');
    check(!(await memo.isVisible()), 'записка видна без сотрудника');
    await page.selectOption('.who select', { index: 1 });
    check(await memo.isVisible(), 'записка не появилась после выбора сотрудника');
    const who = (await page.locator('.who select option:checked').textContent()).trim();

    // место на закрытом ярусе: обычные игрушки недоступны, игрушка дня — да
    const any = page.locator('.slot.any');
    check(await any.count() > 0, 'нет мест закрытых ярусов для игрушки дня');
    await any.first().click();
    const tierButtons = page.locator(`${TIER} button`);
    const enabled = await tierButtons.evaluateAll((bs) => bs.filter((b) => !b.disabled).length);
    check(enabled === 0, `на закрытом ярусе доступно обычных игрушек: ${enabled}`);
    check(await page.locator('.day .card.day button').isEnabled(), 'игрушка дня недоступна на свободном месте');

    await memo.fill('За первую оплату декабря!');
    const q = await askOf(page, '.day .card.day button');
    const m = /^Повесить игрушку дня «([^»]+)» за 14 монет на место (\d+)\? Посвящение: (.+); записка: «За первую оплату декабря!»$/.exec(q);
    check(m !== null, `вопрос игрушки дня: ${q}`);
    check(m?.[3] === who, `посвящение в вопросе «${m?.[3]}», выбран «${who}»`);
    if (OUT) await page.screenshot({ path: `${OUT}/rg-${tag}-day-ask.png` });
    await confirm(page);
    await page.waitForFunction(() => document.querySelector('.day')?.textContent?.includes('Сегодня её купила СР1'), null, { timeout: 30000 });
    const snap = await snapshotOf(mock);
    const bought = snap.purchases.find((p) => p.group === 'СР1' && DAY_POOL.includes(p.item) && p.cancelledAt === null && p.date === snap.serverNow.slice(0, 10));
    check(bought !== undefined, 'игрушка дня не записалась');
    check(bought?.note === 'За первую оплату декабря!', `записка на сервере: ${bought?.note}`);
    check(bought?.slot === Number(m?.[2]), `место на сервере ${bought?.slot}, в вопросе ${m?.[2]}`);
    check(!(await memo.isVisible()) || (await memo.inputValue()) === '', 'записка не очистилась после покупки');

    // редкая — один раз за игру, на любое место
    await page.locator('.slot.any').first().click();
    const rq = await askOf(page, '.card.rare button');
    check(/^Повесить редкую «[^»]+» за \d+ монет на место \d+\?/.test(rq), `вопрос редкой: ${rq}`);
    await confirm(page);
    await page.waitForFunction(() => document.querySelector('.card.rare button')?.textContent === 'Уже есть', null, { timeout: 30000 });
    check(await page.locator('.card.rare button').isDisabled(), 'редкую можно купить второй раз');

    if (OUT) await page.screenshot({ path: `${OUT}/rg-${tag}-after.png`, fullPage: true });
    const wide = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    check(!wide, 'горизонтальная прокрутка');
  });
}

for (const [tag, viewport] of [['телефон', PHONE], ['ноутбук', LAPTOP]]) {
  await scenario(`комната РГ (${tag}): примерка без покупки, покупка дивана в горчичном`, async ({ mock, check, open }) => {
    await grant(mock, 'СР1', 60, 'keys');
    const page = await open('СР1', viewport);
    let buys = 0;
    const start = (await snapshotOf(mock)).purchases.length;
    page.on('request', (r) => { if (r.method() === 'POST' && (r.postData() ?? '').includes('"action":"buy"')) buys++; });
    check(await page.locator('.room-panel .room').count() === 1, 'нет комнаты на странице');
    check(await page.locator('.place-btn').count() === 10, `мест ${await page.locator('.place-btn').count()} из 10`);

    // примерка: диван — листаем до вещи, которой сейчас нет, цвет горчичный; комната сразу показывает, запросов нет
    const sofaArt = () => page.getAttribute('.room-panel .room-thing[data-place="sofa"]', 'src', { timeout: 2000 }).catch(() => null);
    const was = await sofaArt();
    const cardName = () => page.textContent('.carousel .card .name');
    const tryOnSofa = async () => {
      await page.click('.place-btn[data-place="sofa"]');
      const now = (await page.textContent('.place-detail h3')) ?? '';
      await page.locator('.carousel .arrow').nth(1).click();
      while (now.includes(`сейчас: ${await cardName()} (`)) await page.locator('.carousel .arrow').nth(1).click();
      await page.locator('.colors .color').nth(3).click();
      return (await cardName()) ?? '';
    };
    let name = await tryOnSofa();
    const item = CATALOG.find((i) => i.place === 'sofa' && i.name === name);
    const art = await sofaArt();
    check(item !== undefined && (art ?? '').endsWith(`thing-${item.code}-3.webp`), `примерка в комнате: ${art} для «${name}»`);
    check(await page.locator('.room-panel .room-hl').count() === 1, 'место примерки не подсвечено');
    // подсветка — вокруг самой примеряемой вещи (комнаты 2.0)
    const around = await page.evaluate(() => {
      const hl = document.querySelector('.room-panel .room-hl')?.getBoundingClientRect();
      const t = document.querySelector('.room-panel .room-thing[data-place="sofa"]')?.getBoundingClientRect();
      return !!hl && !!t && hl.left <= t.left + 2 && hl.right >= t.right - 2 && hl.top <= t.top + 2 && hl.bottom >= t.bottom - 2;
    });
    check(around, 'подсветка примерки не охватывает вещь');
    check(buys === 0, `примерка отправила покупку: ${buys}`);
    const before = await snapshotOf(mock);
    check(before.purchases.length === start, `примерка записала покупку на сервер: ${start} → ${before.purchases.length}`);
    if (OUT) await page.screenshot({ path: `${OUT}/rg-${tag}-room-try.png`, fullPage: true });

    // РГ примерил и ушёл: после обновления страницы в комнате прежняя вещь, покупок нет
    await page.reload();
    if (await page.locator('input[type=password]').count()) {
      await page.selectOption('select', 'СР1');
      await page.fill('input[type=password]', mock.groupPins['СР1']);
      await page.click('button[type=submit]');
    }
    await page.waitForSelector('.room-panel .room', { timeout: 30000 });
    const back = await sofaArt();
    check(back === was, `после обновления на месте дивана: ${back}, было ${was}`);
    check(buys === 0 && (await snapshotOf(mock)).purchases.length === start, `после обновления покупок: ${buys}`);
    name = await tryOnSofa();

    // покупка с цветом
    const q = await askOf(page, '.buy-room');
    check(new RegExp(`^Поставить на место «Диван» «${name}» \\(горчичный\\) за \\d+ ключ\\S*\\?( Заменит «[^»]+»\\.)?$`).test(q), `вопрос: ${q}`);
    await confirm(page);
    await page.waitForFunction((n) => document.querySelector('.place-detail h3')?.textContent?.includes(`сейчас: ${n} (горчичный)`), name, { timeout: 30000 });
    const after = await snapshotOf(mock);
    const bought = after.purchases.find((p) => p.group === 'СР1' && p.item === item?.code && p.date === after.serverNow.slice(0, 10) && p.cancelledAt === null);
    check(bought?.color === 3 && bought?.shop === 'cellar', `на сервере: ${JSON.stringify(bought && { shop: bought.shop, color: bought.color })}`);
    check((await page.textContent('.buy-room'))?.trim() === 'Уже стоит', `кнопка после покупки: ${await page.textContent('.buy-room')}`);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    check(!wide, 'горизонтальная прокрутка');
  });
}

await scenario('две группы, вторая получает taken', async ({ mock, check, open }) => {
  await grant(mock, 'СР1', 30);
  await grant(mock, 'СР2', 30);
  const a = await open('СР1', LAPTOP);
  const b = await open('СР2', LAPTOP);
  // СР2 открыла вопрос, но думает; СР1 успела купить
  await b.locator('.slot').last().click();
  const qb = await askOf(b, '.day .card.day button');
  check(qb.startsWith('Повесить игрушку дня'), `вопрос СР2: ${qb}`);
  await a.locator('.slot').first().click();
  await askOf(a, '.day .card.day button');
  await confirm(a);
  await a.waitForFunction(() => document.querySelector('.day')?.textContent?.includes('Сегодня её купила СР1'), null, { timeout: 30000 });
  await confirm(b);
  await b.waitForFunction(() => (document.querySelector('.status')?.textContent ?? '') !== '', null, { timeout: 30000 });
  const said = await b.textContent('.status');
  check(said === 'Игрушку дня уже купила другая группа', `СР2 увидела: ${said}`);
  check((await dayText(b)).includes('Сегодня её купила СР1'), `блок у СР2: ${await dayText(b)}`);
  const snap = await snapshotOf(mock);
  const today = snap.purchases.filter((p) => DAY_POOL.includes(p.item) && p.date === snap.serverNow.slice(0, 10) && p.cancelledAt === null);
  check(today.length === 1 && today[0].group === 'СР1', `игрушек дня сегодня: ${today.map((p) => p.group).join(', ')}`);
  if (OUT) await b.screenshot({ path: `${OUT}/rg-taken.png` });
});

// ── Снегурочки: блок B — карточки ёлки и недели, платёжка с суммой, заглушка поляны ──
/** Текст без различий между пробелами: обычный, неразрывный и узкий — один пробел. */
const flat = (t) => (t ?? '').replace(/\s+/g, ' ').trim();
/** Рубли недели из карточки Снегурочки («12 500 ₽ из …») в копейках. */
async function snowKop(page) {
  const m = /^(\d[\d ]*)(?:,(\d{2}))? ₽/.exec(flat(await page.textContent('[data-snow-amount]')));
  return m ? Number(m[1].replace(/ /g, '')) * 100 + Number(m[2] ?? 0) : NaN;
}
/** Платёжки группы за сегодня по GET мока. */
async function todayCount(mock, group) {
  const s = await snapshotOf(mock);
  const d = s.serverNow.slice(0, 10);
  return s.provisional.filter((p) => p.date === d && p.group === group).reduce((a, p) => a + p.count, 0);
}
const PAY_BUTTON = '[data-pay-form] button[type=submit]';
async function payFor(page, text) {
  await page.fill('[data-pay-amount]', text);
  await page.click(PAY_BUTTON);
}
const todayHas = (page, re) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-pay-today]')?.textContent ?? ''), re.source, { timeout: 30000 });

await scenario('Снегурочки: платёжка с суммой', async ({ mock, check, open }) => {
  const page = await open('СР1', LAPTOP);
  check(flat(await page.textContent('[data-tree-card]')).includes('Ёлка · план на декабрь'), 'нет карточки ёлки');
  check(/\d+ из [\d,]+ оплат/.test(flat(await page.textContent('[data-tree-card]'))), `карточка ёлки: ${flat(await page.textContent('[data-tree-card]'))}`);
  check(flat(await page.textContent('[data-snow-card]')).includes('Снегурочка · неделя 1 (07.12–13.12)'), `карточка Снегурочки: ${flat(await page.textContent('[data-snow-card]'))}`);
  // сетка 1:1: заглушка справа от карточек, сверху вровень
  const [card, stage] = await Promise.all(['[data-tree-card]', '[data-snow-stage]'].map((s) => page.locator(s).boundingBox()));
  check(stage.x >= card.x + card.width && Math.abs(stage.y - card.y) < 2, `ноутбук: заглушка не справа (${JSON.stringify({ card, stage })})`);

  const before = await todayCount(mock, 'СР1');
  const kop0 = await snowKop(page);
  check(Number.isFinite(kop0), `сумма недели: ${await page.textContent('[data-snow-amount]')}`);
  check(!/12\s500/.test(await page.textContent('[data-pay-today]')), 'в «Сегодня» уже есть 12 500');
  await payFor(page, '12500');
  await todayHas(page, /12\s500/);
  check((await page.inputValue('[data-pay-amount]')) === '', 'поле суммы не очистилось');
  const kop1 = await snowKop(page);
  check(kop1 - kop0 === 1_250_000, `сумма недели: ${kop0} → ${kop1} коп.`);
  check((await todayCount(mock, 'СР1')) === before + 1, `платёжек сегодня на сервере: ${before} → ${await todayCount(mock, 'СР1')}`);
  if (OUT) await page.screenshot({ path: `${OUT}/rg-ноутбук-snow.png` });
});

await scenario('Снегурочки: сумма переживает опрос', async ({ mock, check, open }) => {
  const page = await open('СР1', LAPTOP, '&pollMs=500');
  const input = page.locator('[data-pay-amount]');
  await input.click();
  await page.keyboard.type('8900');
  await page.keyboard.press('ArrowLeft');
  // снимок меняется на сервере — опрос перерисовывает страницу
  const coins = await page.textContent('.wallet .coin.coins b');
  await grant(mock, 'СР1', 60);
  await page.waitForFunction((c) => document.querySelector('.wallet .coin.coins b')?.textContent !== c, coins, { timeout: 10000 });
  await page.waitForTimeout(1500);
  check((await input.inputValue()) === '8900', `после опроса в поле: «${await input.inputValue()}»`);
  check(await page.evaluate(() => document.activeElement?.matches('[data-pay-amount]') ?? false), 'после опроса фокус ушёл из поля');
  check(await page.evaluate(() => document.activeElement?.selectionStart) === 3, 'после опроса курсор сдвинулся');
});

await scenario('Снегурочки: убрать последнюю', async ({ mock, check, open }) => {
  const page = await open('СР1', LAPTOP);
  const before = await todayCount(mock, 'СР1');
  await payFor(page, '8900');
  await todayHas(page, /8\s900/);
  const q = flat(await askOf(page, '[data-pay-remove]'));
  check(q === 'Убрать последнюю платёжку на 8 900 ₽?', `вопрос: ${q}`);
  await confirm(page);
  await page.waitForFunction(() => !/8\s900/.test(document.querySelector('[data-pay-today]')?.textContent ?? ''), null, { timeout: 30000 });
  check((await todayCount(mock, 'СР1')) === before, `платёжек сегодня на сервере: ${before} → ${await todayCount(mock, 'СР1')}`);
  // числа дня внёс координатор: их РГ не убирает
  check(await page.locator('[data-pay-remove]').isDisabled(), 'после снятия своей платёжки «Убрать последнюю» доступна');
});

await scenario('Снегурочки: пустая и непонятная сумма — сохранить нельзя', async ({ mock, check, open }) => {
  const page = await open('СР1', LAPTOP);
  let posts = 0;
  page.on('request', (r) => { if (r.method() === 'POST' && (r.postData() ?? '').includes('"action":"addPayment"')) posts++; });
  const before = await todayCount(mock, 'СР1');
  const button = page.locator(PAY_BUTTON);
  const hint = page.locator('[data-pay-hint]');
  check(await button.isDisabled(), 'пустое поле: кнопка доступна');
  check(!(await hint.isVisible()), 'пустое поле: видна подсказка');
  const nbsp = String.fromCharCode(0xa0);
  for (const text of ['12 500', `12${nbsp}500`, '12.500', 'abc', '-5', '1e3']) {
    await page.fill('[data-pay-amount]', text);
    check(await button.isDisabled(), `«${text}»: кнопка доступна`);
    check((await hint.isVisible()) && flat(await hint.textContent()) === RUB_HINT, `«${text}»: подсказка «${await hint.textContent()}»`);
  }
  check(await page.locator('[data-pay-amount].bad').count() === 1, 'непонятная сумма: поле не подсвечено');
  if (OUT) await page.screenshot({ path: `${OUT}/rg-ноутбук-snow-bad.png` });
  await page.fill('[data-pay-amount]', '12 500');
  await page.press('[data-pay-amount]', 'Enter');
  await page.waitForTimeout(800);
  check(posts === 0, `Enter с непонятной суммой отправил платёжек: ${posts}`);
  check((await todayCount(mock, 'СР1')) === before, 'Enter с непонятной суммой изменил число на сервере');
  await page.fill('[data-pay-amount]', '12500,50');
  check((await button.isEnabled()) && !(await hint.isVisible()), 'годная сумма: кнопка выключена или видна подсказка');
});

await scenario('Снегурочки: телефон', async ({ check, open }) => {
  const page = await open('СР1', PHONE);
  for (const sel of ['[data-tree-card]', '[data-snow-card]', '[data-pay-form]', '[data-snow-stage]']) check(await page.locator(sel).isVisible(), `не видно ${sel}`);
  check(!(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)), 'горизонтальная прокрутка');
  const [form, stage] = await Promise.all(['[data-pay-form]', '[data-snow-stage]'].map((s) => page.locator(s).boundingBox()));
  check(stage.y >= form.y + form.height - 1, 'телефон: заглушка не под платёжкой');
  if (OUT) await page.screenshot({ path: `${OUT}/rg-телефон-snow.png`, fullPage: true });
});

// ── Снегурочки, часть 2: миниатюра поляны ──
const cardCandies = async (page) => Number((/🍬 (\d+)/.exec(flat(await page.textContent('[data-snow-card]'))) ?? [])[1] ?? NaN);
const gladeNum = (page, g) => page.locator(`[data-glade-group="${g}"] .num`).textContent().then(flat);

await scenario('поляна: шестеро, своя золотая, числа как в карточке', async ({ check, open }) => {
  const page = await open('СР1', LAPTOP);
  await page.waitForSelector('[data-glade-mini] [data-glade-group] .num', { timeout: 30000 });
  check(await page.locator('[data-glade-group]').count() === 6, `групп на поляне: ${await page.locator('[data-glade-group]').count()}`);
  const own = await page.locator('[data-glade-group] .plate.own').allTextContents();
  check(own.length === 1 && flat(own[0]) === 'СР1', `своя табличка: ${JSON.stringify(own)}`);
  check(await page.locator('[data-glade-group="СР1"] .oval').count() === 1 && await page.locator('[data-glade-mini] .oval:not([hidden])').count() === 1, 'золотой овал не только у своей');
  const k = await cardCandies(page);
  check(Number.isFinite(k) && (await gladeNum(page, 'СР1')) === String(k), `СР1: на мешке ${await gladeNum(page, 'СР1')}, в карточке ${k}`);
  check(await page.locator('[data-glade-expand]').isVisible(), 'нет «Развернуть»');
  if (OUT) await page.screenshot({ path: `${OUT}/rg-ноутбук-поляна.png` });
});

await scenario('поляна: платёжка — число бежит и «+N»', async ({ check, open }) => {
  const page = await open('СР1', LAPTOP);
  await page.waitForSelector('[data-glade-group="СР1"] .num', { timeout: 30000 });
  const before = Number(await gladeNum(page, 'СР1'));
  await payFor(page, '20000');
  await page.waitForSelector('[data-glade-group="СР1"] .plus:not([hidden])', { timeout: 30000 });
  const plus = flat(await page.textContent('[data-glade-group="СР1"] .plus'));
  const t0 = Date.now();
  await page.waitForFunction(() => /🍬 (\d+)/.exec(document.querySelector('[data-snow-card]')?.textContent ?? '')?.[1] === document.querySelector('[data-glade-group="СР1"] .num')?.textContent?.trim(), null, { timeout: 6000 }).catch(() => {});
  const k = await cardCandies(page);
  check((await gladeNum(page, 'СР1')) === String(k), `через ${Date.now() - t0} мс на мешке ${await gladeNum(page, 'СР1')}, в карточке ${k}`);
  check(plus === `+${k - before}`, `надпись «${plus}», ждали «+${k - before}»`);
  check(await page.locator('[data-glade-group]:not([data-glade-group="СР1"]) .plus:not([hidden])').count() === 0, 'у соседей «+N»');
});

await scenario('поляна: правка координатора — без «+N»', async ({ mock, check, open }) => {
  const page = await open('СР1', LAPTOP, '&pollMs=500');
  await page.waitForSelector('[data-glade-group="СР1"] .num', { timeout: 30000 });
  const before = await gladeNum(page, 'СР1');
  const s = await snapshotOf(mock);
  const today = s.serverNow.slice(0, 10);
  const day = s.provisional.find((p) => p.date === today && p.group === 'СР1') ?? { count: 0, amount: 0 };
  const r = await post(mock, { action: 'setProvisional', pin: MOCK_ADMIN_PIN, date: today, group: 'СР1', count: Math.max(1, day.count), amount: (day.amount ?? 0) + 5_000_000 });
  check(r.ok, `правка дня на моке: ${r.error}`);
  let sawPlus = false;
  const t0 = Date.now();
  while (Date.now() - t0 < 8000 && (await gladeNum(page, 'СР1')) === before) {
    sawPlus ||= await page.locator('[data-glade-group="СР1"] .plus:not([hidden])').count() > 0;
    await page.waitForTimeout(100);
  }
  for (let i = 0; i < 20; i++) { sawPlus ||= await page.locator('[data-glade-mini] .plus:not([hidden])').count() > 0; await page.waitForTimeout(100); }
  check((await gladeNum(page, 'СР1')) !== before, `число не поменялось: ${before}`);
  check(!sawPlus, 'после правки координатора появилось «+N»');
});

await scenario('поляна: скрытая вкладка — такт стоит', async ({ check, open }) => {
  const page = await open('СР1', LAPTOP);
  await page.waitForSelector('[data-glade-mini]', { timeout: 30000 });
  const ticks = () => page.evaluate(() => Number(document.querySelector('[data-glade-mini]')?.dataset.ticks ?? NaN));
  const vis = (v) => page.evaluate((state) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
    document.dispatchEvent(new Event('visibilitychange'));
  }, v);
  await page.waitForTimeout(1500);
  check((await ticks()) > 0, 'такт не идёт');
  await vis('hidden');
  const a = await ticks();
  await page.waitForTimeout(3000);
  check((await ticks()) === a, `скрытая вкладка: такт ${a} → ${await ticks()}`);
  await vis('visible');
  await page.waitForTimeout(2500);
  check((await ticks()) > a, 'после возврата такт не идёт');
});

// ── Снегурочки, часть 2: «Развернуть» — поляна на Phaser ──
const EXPANDED = '.snow-block.expanded';
async function expand(page) {
  await page.click('[data-glade-expand]');
  await page.waitForSelector(EXPANDED, { timeout: 10000 });
}
const gladeNumbers = (page) => page.evaluate(() => document.querySelector('[data-snow-glade]')?.dataset.numbers ?? '');

await scenario('раскрыть и свернуть: сумма, фокус, прокрутка', async ({ check, open }) => {
  const page = await open('СР1', LAPTOP);
  await page.fill('[data-pay-amount]', '8900');
  await page.evaluate(() => scrollTo(0, 120));
  const y0 = await page.evaluate(() => scrollY);
  for (const how of ['Esc', 'кнопка']) {
    await expand(page);
    await page.waitForSelector('[data-snow-glade] canvas', { timeout: 30000 });
    if (how === 'Esc') await page.keyboard.press('Escape');
    else await page.click('[data-glade-collapse]');
    await page.waitForSelector(EXPANDED, { state: 'detached', timeout: 5000 });
    check((await page.inputValue('[data-pay-amount]')) === '8900', `${how}: в поле «${await page.inputValue('[data-pay-amount]')}»`);
    check(await page.evaluate(() => document.activeElement?.matches('[data-glade-expand]') ?? false), `${how}: фокус не на «Развернуть»`);
    check((await page.evaluate(() => scrollY)) === y0, `${how}: прокрутка ${y0} → ${await page.evaluate(() => scrollY)}`);
  }
});

await scenario('раскладка на ноутбуке: миниатюра вровень с карточками, платёжка снизу во всю ширину; раскрытая поляна — во всё окно', async ({ check, open }) => {
  const page = await open('СР1', LAPTOP);
  await page.waitForSelector('[data-glade-group="СР1"] .num', { timeout: 30000 });
  const boxOf = (sel) => page.locator(sel).boundingBox();
  const [tree, snow, form, stage, block] = await Promise.all(['[data-tree-card]', '[data-snow-card]', '[data-pay-form]', '[data-snow-stage]', '[data-snow-block]'].map(boxOf));
  check(Math.abs(stage.y + stage.height - (snow.y + snow.height)) < 2, `миниатюра не вровень с карточкой недели: низ ${stage.y + stage.height} и ${snow.y + snow.height}`);
  check(form.y >= stage.y + stage.height - 1 && form.width > block.width * 0.9, `платёжка не снизу во всю ширину: ${JSON.stringify({ form, block })}`);
  check(Math.abs(tree.y - stage.y) < 2, 'миниатюра не вровень с ёлкой сверху');
  await page.evaluate(() => scrollTo(0, 60));
  await expand(page);
  await page.waitForSelector('[data-snow-glade] canvas', { timeout: 30000 });
  await page.waitForTimeout(400);
  const glade = await page.evaluate(() => { const r = document.querySelector('[data-snow-glade]').getBoundingClientRect(); return { top: r.top, bottom: r.bottom, width: r.width }; });
  check(glade.top >= 0 && glade.bottom <= 768, `раскрытая поляна не помещается в окно: ${JSON.stringify(glade)}`);
  check(glade.width >= 1150, `раскрытая поляна узкая: ${glade.width}`);
  check(!(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)), 'горизонтальная прокрутка у раскрытой поляны');
  // карточки над раскрытой поляной — одной высоты и вровень с ней по краям
  const cards = await Promise.all(['[data-tree-card]', '[data-snow-card]', '[data-pay-form]'].map(boxOf));
  const g = await boxOf('[data-snow-glade]');
  check(Math.max(...cards.map((c) => c.height)) - Math.min(...cards.map((c) => c.height)) < 2, `карточки разной высоты: ${cards.map((c) => Math.round(c.height)).join(', ')}`);
  check(Math.abs(cards[0].x - g.x) < 2 && Math.abs(cards[2].x + cards[2].width - (g.x + g.width)) < 2, `карточки не вровень с поляной: ${JSON.stringify({ first: cards[0].x, last: cards[2].x + cards[2].width, glade: [g.x, g.x + g.width] })}`);
  // карточки заполнены: последняя строка каждой — у её низа, без пустоты под текстом
  const gaps = await page.evaluate(() => ['[data-tree-card]', '[data-snow-card]', '[data-pay-form]'].map((sel) => {
    const card = document.querySelector(sel);
    const last = [...card.children].filter((c) => c.getBoundingClientRect().height > 0).at(-1);
    return Math.round(card.getBoundingClientRect().bottom - last.getBoundingClientRect().bottom);
  }));
  check(gaps.every((d) => d <= 20), `пустота под текстом карточек: ${gaps.join(', ')} px`);
  // и посередине тоже: платёжка не раздувает ряд — между строками карточки нет дыры
  const holes = await page.evaluate(() => ['[data-tree-card]', '[data-snow-card]', '[data-pay-form]'].map((sel) => {
    const kids = [...document.querySelector(sel).children].map((c) => c.getBoundingClientRect()).filter((r) => r.height > 0).sort((a, b) => a.top - b.top);
    return Math.round(Math.max(0, ...kids.slice(1).map((r, i) => r.top - kids[i].bottom)));
  }));
  check(holes.every((d) => d <= 72), `дыра между строками карточек: ${holes.join(', ')} px`);
  await page.click('[data-glade-collapse]');
  await page.waitForSelector(EXPANDED, { state: 'detached' });
  check((await page.evaluate(() => scrollY)) === 60, `после «Свернуть» прокрутка ${await page.evaluate(() => scrollY)}, была 60`);
  if (OUT) await page.screenshot({ path: `${OUT}/rg-ноутбук-раскладка.png` });
});

await scenario('таблички «снежные»: своя золотая, у остальных — белая со снежинками, шрифт Marmelad', async ({ check, open }) => {
  const page = await open('СР1', LAPTOP);
  await page.waitForSelector('[data-glade-group="СР1"] .num', { timeout: 30000 });
  const mini = await page.evaluate(() => [...document.querySelectorAll('[data-glade-mini] .plate')].map((el) => {
    const cs = getComputedStyle(el);
    return { own: el.classList.contains('own'), font: cs.fontFamily, bg: cs.backgroundImage, flake: getComputedStyle(el, '::before').content };
  }));
  check(mini.length === 6 && mini.every((m) => /Marmelad/.test(m.font) && /gradient/.test(m.bg) && /❄/.test(m.flake)), `миниатюра: таблички не снежные ${JSON.stringify(mini[0])}`);
  await expand(page);
  await page.waitForSelector('[data-snow-glade] canvas', { timeout: 30000 });
  await page.waitForTimeout(1200);
  // цвет таблички — по пикселю холста её картинки слева от снежинки
  const colors = () => page.evaluate(() => Object.fromEntries(Object.entries(window.__glade.spots).map(([g, p]) => {
    const img = p.plate.texture.getSourceImage();
    const d = img.getContext('2d').getImageData(Math.round(img.width * 0.04) + 3, Math.round(img.height * 0.4), 1, 1).data;
    return [g, [d[0], d[1], d[2]]];
  })));
  const c = await colors();
  const snowy = ([r, g, b]) => r > 200 && g > 210 && b > 225;
  const gold = ([r, g, b]) => r > 220 && g > 150 && b < 140;
  check(gold(c['СР1']), `своя табличка не золотая: ${c['СР1']}`);
  for (const g of ['СР2', 'СР3', 'СР5', 'СР6', 'СР9']) check(snowy(c[g]), `табличка ${g} не снежная: ${c[g]}`);
  // смена размера окна: картинки табличек перерисованы, старые не копятся
  for (const w of [1200, 1366, 1100, 1366]) {
    await page.setViewportSize({ width: w, height: 768 });
    await page.waitForTimeout(700);
  }
  const keys = await page.evaluate(() => window.__glade.textures.getTextureKeys().filter((k) => k.startsWith('plate-')).length);
  check(keys === 6, `картинок табличек: ${keys}`);
  if (OUT) await page.locator('[data-snow-glade]').screenshot({ path: `${OUT}/rg-таблички.png` });
});

await scenario('чанк поляны — только по раскрытию', async ({ check, open }) => {
  const page = await open('СР1', LAPTOP);
  const seen = [];
  page.on('request', (r) => { if (/phaser|snow\/glade/i.test(r.url())) seen.push(r.url()); });
  await page.waitForTimeout(1500);
  check(seen.length === 0, `до раскрытия загружено: ${seen.slice(0, 3).join(', ')}`);
  await expand(page);
  await page.waitForSelector('[data-snow-glade] canvas', { timeout: 30000 });
  check(seen.length > 0, 'после раскрытия чанк поляны не загружался');
  for (let i = 0; i < 5; i++) {
    await page.click('[data-glade-collapse]');
    await page.waitForSelector(EXPANDED, { state: 'detached' });
    await expand(page);
  }
  check(await page.locator('canvas').count() === 1, `canvas на странице: ${await page.locator('canvas').count()}`);
  if (OUT) await page.screenshot({ path: `${OUT}/rg-ноутбук-поляна-раскрыта.png` });
});

await scenario('большая платёжка', async ({ check, open }) => {
  const page = await open('СР1', LAPTOP);
  await expand(page);
  await page.waitForFunction(() => /СР1:\d+/.test(document.querySelector('[data-snow-glade]')?.dataset.numbers ?? ''), null, { timeout: 30000 });
  await payFor(page, '280000');
  let maxBodies = 0;
  const t0 = Date.now();
  let k = NaN;
  let shown = '';
  while (Date.now() - t0 < 13000) {
    maxBodies = Math.max(maxBodies, Number(await page.evaluate(() => document.querySelector('[data-snow-glade]')?.dataset.bodies ?? 0)));
    k = await cardCandies(page);
    shown = (/СР1:([\d-]+)/.exec(await gladeNumbers(page)) ?? [])[1] ?? '';
    if (Date.now() - t0 > 2000 && shown === String(k) && maxBodies > 0) break;
    await page.waitForTimeout(100);
  }
  check(maxBodies > 0, 'конфеты не падали');
  check(maxBodies <= 40, `активных тел до ${maxBodies}`);
  check(shown === String(k), `через ${Date.now() - t0} мс на поляне ${shown}, в карточке ${k}`);
  if (OUT) await page.screenshot({ path: `${OUT}/rg-ноутбук-поляна-падение.png` });
});

await scenario('поляна без картинок', async ({ check, open }) => {
  const page = await open('СР1', LAPTOP, '', /Failed to load resource|net::ERR|картинка поляны|Failed to fetch dynamically imported module/);
  let errors = 0;
  page.on('pageerror', () => errors++);
  await page.route('**/assets/snow/**', (r) => r.abort());
  await page.route('**/snow/glade/**', (r) => r.abort());
  await payFor(page, '12500');
  await todayHas(page, /12\s500/);
  await expand(page);
  await page.waitForFunction(() => (document.querySelector('[data-snow-glade]')?.textContent ?? '').includes('Поляну не удалось загрузить — обновите страницу'), null, { timeout: 30000 });
  check(errors === 0, `ошибок страницы: ${errors}`);
  await page.click('[data-glade-collapse]');
  await page.fill('[data-pay-amount]', '700');
  check(await page.locator(PAY_BUTTON).isEnabled(), 'после ошибки поляны платёжка недоступна');
});

await scenario('телефон: раскрыто без прокрутки вбок', async ({ check, open }) => {
  const page = await open('СР1', PHONE);
  await expand(page);
  await page.waitForSelector('[data-snow-glade] canvas', { timeout: 30000 });
  check(!(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)), 'горизонтальная прокрутка');
  const [form, glade] = await Promise.all(['[data-pay-form]', '[data-snow-glade]'].map((s) => page.locator(s).boundingBox()));
  check(glade.y >= form.y + form.height - 1, 'телефон: поляна не под панелями');
  if (OUT) await page.screenshot({ path: `${OUT}/rg-телефон-поляна-раскрыта.png`, fullPage: true });
});

// ── итоговый обзор части 2: горка, снятие платёжки во время падения ──
async function removeLast(page) {
  await page.click('[data-pay-remove]');
  await page.waitForSelector('dialog.ask[open]');
  await page.waitForTimeout(600);
  await page.click('dialog.ask button.primary');
}
const falling = (page) => page.evaluate(() => document.querySelector('[data-snow-glade]')?.dataset.falling ?? '');

await scenario('поляна: горка конфет в мешке после падения', async ({ check, open }) => {
  const page = await open('СР1', LAPTOP);
  await expand(page);
  await page.waitForFunction(() => /СР1:\d+/.test(document.querySelector('[data-snow-glade]')?.dataset.numbers ?? ''), null, { timeout: 30000 });
  await payFor(page, '20000');
  await page.waitForFunction(() => Number(document.querySelector('[data-snow-glade]')?.dataset.bodies ?? 0) > 0, null, { timeout: 30000 });
  await page.waitForFunction(() => Number(document.querySelector('[data-snow-glade]')?.dataset.bodies ?? 0) === 0, null, { timeout: 20000 });
  const pile = await page.evaluate(() => { const p = window.__glade.spots['СР1'].pile; return [p.texture.width, p.texture.height]; });
  check(pile[0] >= 40 && pile[1] >= 20, `текстура горки ${pile.join('×')}`);
  if (OUT) await page.locator('[data-snow-glade]').screenshot({ path: `${OUT}/rg-поляна-горка.png` });
  // большое начисление: конфеты падают внутрь просвечивающего мешка (снимки — с OUT); мимо мешка не летят по
  // построению — места внутри силуэта проверяет pour.test.ts
  await payFor(page, '280000');
  await page.waitForFunction(() => Number(document.querySelector('[data-snow-glade]')?.dataset.bodies ?? 0) > 0, null, { timeout: 30000 });
  for (const t of [1000, 2500, 5000]) {
    await page.waitForTimeout(t === 1000 ? 1000 : t === 2500 ? 1500 : 2500);
    if (OUT) await page.locator('[data-snow-glade]').screenshot({ path: `${OUT}/rg-поляна-падение-${t}.png` });
  }
  await page.waitForFunction(() => !(document.querySelector('[data-snow-glade]')?.dataset.falling ?? '').includes('СР1'), null, { timeout: 20000 });
  if (OUT) await page.locator('[data-snow-glade]').screenshot({ path: `${OUT}/rg-поляна-горка-большая.png` });
});

await scenario('поляна: «Убрать последнюю» во время падения — праздник кончается, число как в карточке', async ({ check, open }) => {
  const page = await open('СР1', LAPTOP);
  await expand(page);
  await page.waitForFunction(() => /СР1:\d+/.test(document.querySelector('[data-snow-glade]')?.dataset.numbers ?? ''), null, { timeout: 30000 });
  await payFor(page, '280000');
  await page.waitForFunction(() => Number(document.querySelector('[data-snow-glade]')?.dataset.bodies ?? 0) > 0, null, { timeout: 30000 });
  await removeLast(page);
  await page.waitForFunction(() => !/280\s000/.test(document.querySelector('[data-pay-today]')?.textContent ?? ''), null, { timeout: 30000 });
  await page.waitForTimeout(1500);
  const k = await cardCandies(page);
  const shown = (/СР1:([\d-]+)/.exec(await gladeNumbers(page)) ?? [])[1];
  check(!(await falling(page)).includes('СР1'), 'после снятия платёжки падение продолжается');
  check(shown === String(k), `после снятия: на поляне ${shown}, в карточке ${k}`);
});

await scenario('миниатюра: «Убрать последнюю» — «+N» снятой платёжки пропадает', async ({ check, open }) => {
  const page = await open('СР1', LAPTOP);
  await page.waitForSelector('[data-glade-group="СР1"] .num', { timeout: 30000 });
  await payFor(page, '20000');
  await page.waitForSelector('[data-glade-group="СР1"] .plus:not([hidden])', { timeout: 30000 });
  // такт стоит (скрытая вкладка): «+N» уходит только от самого снимка
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await removeLast(page);
  await page.waitForFunction(() => !/20\s000/.test(document.querySelector('[data-pay-today]')?.textContent ?? ''), null, { timeout: 30000 });
  await page.waitForTimeout(300);
  check(await page.locator('[data-glade-group="СР1"] .plus:not([hidden])').count() === 0, '«+N» снятой платёжки висит');
  check((await gladeNum(page, 'СР1')) === String(await cardCandies(page)), `миниатюра: ${await gladeNum(page, 'СР1')}, карточка ${await cardCandies(page)}`);
});

await scenario('миниатюра: снежинки не взлетают вверх — перенос снизу наверх мгновенный', async ({ check, open }) => {
  const page = await open('СР1', LAPTOP);
  await page.waitForSelector('[data-glade-group="СР1"] .num', { timeout: 30000 });
  // плавный подъём: снежинка между замерами 100 мс сдвинулась вверх на 0,5–50 % высоты (перенос — почти на всю высоту за раз)
  const rising = await page.evaluate(() => new Promise((done) => {
    const box = document.querySelector('[data-glade-mini]');
    const flakes = [...box.querySelectorAll('.flake')];
    const at = () => flakes.map((f) => f.getBoundingClientRect().top);
    let last = at();
    let n = 0;
    const id = setInterval(() => {
      const h = box.getBoundingClientRect().height;
      const now = at();
      now.forEach((y, i) => { const up = last[i] - y; if (up > h * 0.005 && up < h * 0.5) n++; });
      last = now;
    }, 100);
    setTimeout(() => { clearInterval(id); done(n); }, 14000);
  }));
  check(rising === 0, `снежинки миниатюры плыли вверх: ${rising} замеров`);
});

await scenario('раскрытая поляна: прокрутка страницы не сбрасывает снег — снежинки не прыгают назад', async ({ check, open }) => {
  const page = await open('СР1', LAPTOP);
  await page.waitForSelector('[data-glade-group="СР1"] .num', { timeout: 30000 });
  await expand(page);
  await page.waitForTimeout(1500);
  // снежинки падают вниз; назад (вверх) — только перенос снизу наверх
  await page.evaluate(() => {
    const scene = window.__glade;
    window.__back = 0;
    let last = scene.flakes.map((f) => f.y);
    window.__probe = setInterval(() => {
      const h = scene.scale.height;
      scene.flakes.forEach((f, i) => { if (f.y < last[i] - 1 && last[i] < h - 10) window.__back++; });
      last = scene.flakes.map((f) => f.y);
    }, 50);
  });
  for (let i = 0; i < 12; i++) {
    await page.mouse.wheel(0, i % 2 ? -60 : 80);
    await page.waitForTimeout(150);
  }
  await page.waitForTimeout(700);
  const back = await page.evaluate(() => { clearInterval(window.__probe); return window.__back; });
  check(back === 0, `при прокрутке снежинки прыгнули назад ${back} раз`);
});

// ── Снегурочки, часть 3: финал недели ──
const MONDAY = Date.parse('2026-12-14T10:00:00+03:00');
/** Часы мока — понедельник 14.12 10:00, неделя 1 подведена кнопкой админа (мок без хода часов: { realClock: false }). */
function closeWeek1(mock) {
  mock.backend.advance(MONDAY - mock.backend.now());
  const r = mock.backend.post({ action: 'closeWeek', pin: MOCK_ADMIN_PIN, week: '1' });
  if (!r.ok) throw new Error(`closeWeek: ${JSON.stringify(r)}`);
}
const finalState = (page) => page.evaluate(() => document.querySelector('[data-snow-glade]')?.dataset.final ?? '');
const waitFinal = (page, state, timeout = 30000) => page.waitForFunction((s) => (document.querySelector('[data-snow-glade]')?.dataset.final ?? '') === s, state, { timeout });
const headText = async (page) => flat(await page.textContent('[data-glade-head]'));

await scenario('финал недели: значок на миниатюре, первое раскрытие — награждение и «Фух!», второе — без финала', async ({ mock, check, open }) => {
  closeWeek1(mock);
  const page = await open('СР1', LAPTOP);
  await page.waitForSelector('[data-final-badge]:not([hidden])', { timeout: 30000 });
  check(flat(await page.textContent('[data-final-badge]')) === 'Итоги недели! ⤢', `значок: ${await page.textContent('[data-final-badge]')}`);
  await page.click('[data-final-badge]');
  await page.waitForSelector(EXPANDED, { timeout: 10000 });
  await waitFinal(page, 'award');
  check((await headText(page)).includes('Итоги недели 1'), `заголовок в финале: ${await headText(page)}`);
  await page.waitForTimeout(1500);
  if (OUT) await page.locator('[data-snow-glade]').screenshot({ path: `${OUT}/rg-финал-награждение.png` });
  await waitFinal(page, 'phew', 15000);
  await page.waitForTimeout(1600);
  if (OUT) await page.locator('[data-snow-glade]').screenshot({ path: `${OUT}/rg-финал-фух.png` });
  const during = await gladeNumbers(page);
  await waitFinal(page, '', 15000);
  check(/СР1:0/.test(during), `в «Фух!» числа не обнулились: ${during}`);
  check((await headText(page)).includes('Неделя 2 · 14.12–20.12'), `после финала: ${await headText(page)}`);
  check(await page.locator('[data-final-badge]:not([hidden])').count() === 0, 'значок остался после финала');
  await page.click('[data-glade-collapse]');
  await page.waitForSelector(EXPANDED, { state: 'detached' });
  check(await page.locator('[data-final-badge]:not([hidden])').count() === 0, 'значок вернулся на миниатюре');
  await expand(page);
  await page.waitForTimeout(2500);
  check(await finalState(page) === '', 'финал показан второй раз');
}, { realClock: false });

await scenario('финал недели: «Свернуть» посреди награждения — финал доведён, дальше текущая неделя', async ({ mock, check, open }) => {
  closeWeek1(mock);
  const page = await open('СР1', LAPTOP);
  await page.waitForSelector('[data-final-badge]:not([hidden])', { timeout: 30000 });
  await page.click('[data-final-badge]');
  await waitFinal(page, 'award');
  await page.click('[data-glade-collapse]');
  await page.waitForSelector(EXPANDED, { state: 'detached' });
  check(await finalState(page) === '', 'после «Свернуть» финал идёт');
  await expand(page);
  await page.waitForTimeout(2000);
  check(await finalState(page) === '', 'финал начался снова');
  check((await headText(page)).includes('Неделя 2'), `заголовок: ${await headText(page)}`);
}, { realClock: false });

await scenario('финал недели: вкладку скрыли посреди награждения — по возвращении финал доведён сразу, дальше текущая неделя', async ({ mock, check, open }) => {
  closeWeek1(mock);
  const page = await open('СР1', LAPTOP);
  await page.waitForSelector('[data-final-badge]:not([hidden])', { timeout: 30000 });
  await page.click('[data-final-badge]');
  await waitFinal(page, 'award');
  // Phaser смотрит document.hidden, миниатюра — visibilityState: подменяем оба
  const setHidden = (hidden) => page.evaluate((on) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (on ? 'hidden' : 'visible') });
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => on });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
  await setHidden(true);
  await page.waitForTimeout(600);
  await setHidden(false);
  // целиком финал идёт ~9 с; доведённый — сразу
  await waitFinal(page, '', 1500).catch(() => {});
  check(await finalState(page) === '', `после возврата на вкладку финал идёт: ${await finalState(page)}`);
  check((await headText(page)).includes('Неделя 2'), `заголовок: ${await headText(page)}`);
  await page.waitForTimeout(2000);
  check(await finalState(page) === '', 'финал начался снова');
}, { realClock: false });

await scenario('пустые мешки: «Пусто, грустно» под мешком — в миниатюре и на раскрытой поляне', async ({ mock, check, open }) => {
  closeWeek1(mock);
  const page = await open('СР1', LAPTOP);
  await page.waitForSelector('[data-glade-group="СР5"] .sad:not([hidden])', { timeout: 30000 });
  // под мешком: ниже его, начинается под ним и уходит наружу — от фигурки, а не на неё
  const under = (r) => r.sadTop >= r.sackBottom - 2 && r.sadLeft < r.sackRight && r.sadRight > r.sackLeft
    && Math.sign(r.sadLeft + r.sadRight - r.sackLeft - r.sackRight) === Math.sign(r.sackLeft + r.sackRight - 2 * r.figX);
  for (const g of ['СР1', 'СР5', 'СР6']) {
    const mini = await page.evaluate((grp) => {
      const slot = document.querySelector(`[data-glade-group="${grp}"]`);
      const sad = slot.querySelector('.sad').getBoundingClientRect();
      const sack = slot.querySelector('.sack').getBoundingClientRect();
      return { sadLeft: sad.left, sadRight: sad.right, sadTop: sad.top, sackLeft: sack.left, sackRight: sack.right, sackBottom: sack.bottom, figX: slot.getBoundingClientRect().x };
    }, g);
    check(under(mini), `миниатюра ${g}: надпись не под мешком ${JSON.stringify(mini)}`);
  }
  if (OUT) await page.locator('[data-glade-mini]').screenshot({ path: `${OUT}/rg-пусто-грустно-миниатюра.png` });
  await page.click('[data-final-badge]');
  await waitFinal(page, 'award');
  await waitFinal(page, '', 20000);
  for (const g of ['СР1', 'СР5', 'СР6']) {
    const big = await page.evaluate((grp) => {
      const p = window.__glade.spots[grp];
      const sack = p.sack.getBounds();
      const sad = p.sad.getBounds();
      return { visible: p.sad.visible, sadLeft: sad.left, sadRight: sad.right, sadTop: sad.top, sackLeft: sack.left, sackRight: sack.right, sackBottom: sack.bottom, figX: p.mascot.x };
    }, g);
    check(big.visible, `раскрытая поляна ${g}: «Пусто, грустно» не видно`);
    check(under(big), `раскрытая поляна ${g}: надпись не под мешком ${JSON.stringify(big)}`);
  }
  if (OUT) await page.locator('[data-snow-glade]').screenshot({ path: `${OUT}/rg-пусто-грустно.png` });
}, { realClock: false });

// ── Снегурочки, часть 4а: крупный план и очередь ──
/** Состояние поляны для проверок: крупный план, приближение, очередь, видимый прямоугольник камеры. */
const glade = (page) => page.evaluate(() => {
  const d = document.querySelector('[data-snow-glade]')?.dataset ?? {};
  return { closeup: d.closeup ?? '', zoom: Number(d.zoom ?? NaN), queue: d.queue ?? '', cam: d.cam ?? '', falling: d.falling ?? '', numbers: d.numbers ?? '' };
});
/** Платёжка другой группы прямо на моке (как будто её РГ внёс у себя). */
function otherPay(mock, group, kop) {
  const r = mock.backend.post({ action: 'addPayment', group, groupPin: mock.groupPins[group], delta: 1, amount: kop, ref: `check-rg-${group}-${Date.now()}-${Math.random()}` });
  if (!r.ok) throw new Error(`addPayment ${group}: ${JSON.stringify(r)}`);
}
/** Записывает в странице моменты: обновилось «Сегодня», крупный план своей группы, приближение ≥1,79. */
function recordOwn(page, group) {
  return page.evaluate((g) => {
    const t0 = document.querySelector('[data-pay-today]')?.textContent;
    const rec = { today: null, closeup: null, zoom: null, seen: [] };
    window.__rec = rec;
    const tick = () => {
      const now = performance.now();
      const d = document.querySelector('[data-snow-glade]')?.dataset ?? {};
      if (rec.today === null && document.querySelector('[data-pay-today]')?.textContent !== t0) rec.today = now;
      if (rec.today !== null && rec.closeup === null && d.closeup === g) rec.closeup = now;
      if (rec.closeup !== null && rec.zoom === null && Number(d.zoom) >= 1.79) rec.zoom = now;
      if (rec.seen.at(-1) !== (d.closeup ?? '')) rec.seen.push(d.closeup ?? '');
      if (rec.zoom === null || now - rec.zoom < 15000) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, group);
}
const rec = (page) => page.evaluate(() => window.__rec);
const settled = (page, g) => page.waitForFunction(() => {
  const d = document.querySelector('[data-snow-glade]')?.dataset ?? {};
  return d.closeup === '' && d.zoom === '1.00' && !d.falling;
}, null, { timeout: 40000 });
async function openGlade(open, query = '') {
  const page = await open('СР1', LAPTOP, query);
  await expand(page);
  await page.waitForFunction(() => /СР1:\d+/.test(document.querySelector('[data-snow-glade]')?.dataset.numbers ?? '') && document.querySelector('[data-snow-glade]')?.dataset.zoom === '1.00', null, { timeout: 30000 });
  return page;
}

await scenario('крупный план: своя платёжка — камера к своей, потом общий план', async ({ check, open }) => {
  const page = await openGlade(open);
  await recordOwn(page, 'СР1');
  await payFor(page, '20000');
  await page.waitForFunction(() => window.__rec?.zoom !== null, null, { timeout: 15000 }).catch(() => {});
  const r = await rec(page);
  check(r.today !== null && r.closeup !== null && r.closeup - r.today <= 1500, `камера к своей через ${r.closeup === null ? '—' : Math.round(r.closeup - r.today)} мс после «Сегодня»`);
  check(r.zoom !== null && r.zoom - r.today <= 2200, `крупный план (×1,8) через ${r.zoom === null ? '—' : Math.round(r.zoom - r.today)} мс после «Сегодня»`);
  if (OUT) await page.locator('[data-snow-glade]').screenshot({ path: `${OUT}/rg-крупный-план.png` });
  await settled(page).catch(() => {});
  const g = await glade(page);
  check(g.closeup === '' && g.zoom === 1, `после крупного плана: ${JSON.stringify(g)}`);
  const k = await cardCandies(page);
  check(new RegExp(`СР1:${k}(,|$)`).test(g.numbers), `число на поляне ${g.numbers}, в карточке ${k}`);
});

await scenario('крупный план: две чужие в очереди — своя первой', async ({ mock, check, open }) => {
  const page = await openGlade(open, '&pollMs=1000');
  otherPay(mock, 'СР2', 20_000_000);
  otherPay(mock, 'СР5', 20_000_000);
  await page.waitForFunction(() => document.querySelector('[data-snow-glade]')?.dataset.closeup === 'СР2', null, { timeout: 15000 });
  await page.waitForFunction(() => (document.querySelector('[data-snow-glade]')?.dataset.queue ?? '').includes('СР5'), null, { timeout: 5000 }).catch(() => {});
  await recordOwn(page, 'СР1');
  await payFor(page, '20000');
  await page.waitForFunction(() => window.__rec?.today !== null, null, { timeout: 15000 });
  await page.waitForTimeout(300);
  check((await glade(page)).queue.startsWith('СР1'), `очередь после своей платёжки: ${(await glade(page)).queue}`);
  await page.waitForFunction(() => window.__rec?.zoom !== null, null, { timeout: 15000 }).catch(() => {});
  const r = await rec(page);
  check(r.closeup !== null && r.closeup - r.today <= 1500, `чужой досыпан и камера к своей через ${r.closeup === null ? '—' : Math.round(r.closeup - r.today)} мс`);
  check(r.zoom !== null && r.zoom - r.today <= 2200, `своя в кадре через ${r.zoom === null ? '—' : Math.round(r.zoom - r.today)} мс`);
  await page.waitForFunction(() => document.querySelector('[data-snow-glade]')?.dataset.closeup === 'СР5', null, { timeout: 30000 }).catch(() => {});
  const seen = (await rec(page)).seen.filter(Boolean);
  check(seen.join(',').startsWith('СР2,СР1,СР5'), `порядок крупных планов: ${seen.join(', ')}`);
});

await scenario('крупный план: вторая своя платёжка посреди своего — продление', async ({ check, open }) => {
  const page = await openGlade(open);
  await recordOwn(page, 'СР1');
  await payFor(page, '280000');
  await page.waitForFunction(() => (document.querySelector('[data-snow-glade]')?.dataset.falling ?? '').includes('СР1'), null, { timeout: 15000 });
  await page.waitForTimeout(1500);
  await payFor(page, '20000');
  await settled(page).catch(() => {});
  const seen = (await rec(page)).seen;
  check(seen.join(',') === ',СР1,' || seen.join(',') === 'СР1,', `крупный план прерывался: ${seen.join(' → ')}`);
  const k = await cardCandies(page);
  check(new RegExp(`СР1:${k}(,|$)`).test((await glade(page)).numbers), `число на поляне ${(await glade(page)).numbers}, в карточке ${k}`);
});

await scenario('крупный план: вторая своя платёжка в концовке — крупный план не обрывается посреди падения', async ({ check, open }) => {
  const page = await openGlade(open);
  await page.evaluate(() => {
    const r = { torn: 0, seen: [] };
    window.__outro = r;
    const tick = () => {
      const d = document.querySelector('[data-snow-glade]')?.dataset ?? {};
      if ((d.falling ?? '').includes('СР1') && d.closeup !== 'СР1') r.torn++;
      if (r.seen.at(-1) !== (d.closeup ?? '')) r.seen.push(d.closeup ?? '');
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await payFor(page, '20000');
  await page.waitForFunction(() => (document.querySelector('[data-snow-glade]')?.dataset.falling ?? '').includes('СР1'), null, { timeout: 15000 });
  await page.waitForFunction(() => !(document.querySelector('[data-snow-glade]')?.dataset.falling ?? '').includes('СР1'), null, { timeout: 20000 });
  // концовка — 1,2 с: вторая платёжка приходит посреди неё
  await page.waitForTimeout(250);
  await payFor(page, '280000');
  await settled(page).catch(() => {});
  const r = await page.evaluate(() => window.__outro);
  check(r.torn === 0, `крупный план оборвался посреди падения (${r.torn} кадров): ${r.seen.join(' → ')}`);
  const k = await cardCandies(page);
  check(new RegExp(`СР1:${k}(,|$)`).test((await glade(page)).numbers), `число на поляне ${(await glade(page)).numbers}, в карточке ${k}`);
});

await scenario('крупный план: смена размера окна посреди — та же группа, край фона не виден', async ({ check, open }) => {
  const page = await openGlade(open);
  await payFor(page, '280000');
  await page.waitForFunction(() => Number(document.querySelector('[data-snow-glade]')?.dataset.zoom) >= 1.79, null, { timeout: 15000 });
  await page.setViewportSize({ width: 1180, height: 700 });
  await page.waitForTimeout(800);
  const g = await glade(page);
  const [x, y, w, h, W, H] = g.cam.split(',').map(Number);
  check(g.closeup === 'СР1', `после смены размера крупный план: «${g.closeup}»`);
  check(x >= -0.5 && y >= -0.5 && x + w <= W + 0.5 && y + h <= H + 0.5, `кадр за краем фона: ${g.cam}`);
});

await scenario('крупный план: «Свернуть» посреди — очередь пуста, числа на месте', async ({ mock, check, open }) => {
  const page = await openGlade(open, '&pollMs=1000');
  otherPay(mock, 'СР2', 20_000_000);
  otherPay(mock, 'СР5', 20_000_000);
  await page.waitForFunction(() => document.querySelector('[data-snow-glade]')?.dataset.closeup === 'СР2', null, { timeout: 15000 });
  await page.click('[data-glade-collapse]');
  await page.waitForTimeout(500);
  await expand(page);
  await page.waitForTimeout(500);
  const g = await glade(page);
  check(g.queue === '' && g.closeup === '' && g.zoom === 1, `после «Свернуть» и снова «Развернуть»: ${JSON.stringify(g)}`);
  for (const grp of ['СР2', 'СР5']) {
    const mini = await gladeNum(page, grp);
    check(new RegExp(`${grp}:${mini}(,|$)`).test(g.numbers), `${grp}: на поляне ${g.numbers}, в миниатюре ${mini}`);
  }
});

await scenario('крупный план: опрос без событий очередь не трогает', async ({ mock, check, open }) => {
  const page = await openGlade(open, '&pollMs=1000');
  otherPay(mock, 'СР2', 20_000_000);
  otherPay(mock, 'СР5', 20_000_000);
  otherPay(mock, 'СР9', 20_000_000);
  await page.waitForFunction(() => document.querySelector('[data-snow-glade]')?.dataset.closeup === 'СР2', null, { timeout: 15000 });
  const q0 = (await glade(page)).queue;
  await page.waitForTimeout(3200);
  const g = await glade(page);
  check(q0 === 'СР5,СР9' && g.queue === 'СР5,СР9' && g.closeup === 'СР2', `очередь: ${q0} → ${g.queue}, крупный план ${g.closeup}`);
});

// ── Снегурочки, часть 4а: танец и покой ──
await scenario('танец: своя платёжка — начало, середина, концовка по порядку; фигура не дальше 1,5 сотых от места', async ({ check, open }) => {
  const page = await openGlade(open);
  await page.evaluate(() => {
    const m = window.__glade.spots['СР1'].mascot;
    const r = { x0: m.x, y0: m.y, cqw: window.__glade.scale.width / 100, seq: [], dx: 0, dy: 0 };
    window.__dance = r;
    r.timer = setInterval(() => {
      const part = (/СР1:(\w+)/.exec(document.querySelector('[data-snow-glade]')?.dataset.dance ?? '') ?? [])[1] ?? '';
      if (r.seq.at(-1) !== part) r.seq.push(part);
      r.dx = Math.max(r.dx, Math.abs(m.x - r.x0));
      r.dy = Math.max(r.dy, Math.abs(m.y - r.y0));
    }, 50);
  });
  if (OUT) await page.locator('[data-snow-glade]').screenshot({ path: `${OUT}/rg-общий-план.png` });
  await payFor(page, '280000');
  if (OUT) {
    await page.waitForFunction(() => window.__dance.seq.includes('loop'), null, { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(700);
    await page.locator('[data-snow-glade]').screenshot({ path: `${OUT}/rg-танец.png` });
  }
  await page.waitForFunction(() => window.__dance.seq.includes('outro'), null, { timeout: 40000 }).catch(() => {});
  await settled(page).catch(() => {});
  await page.waitForTimeout(400);
  const r = await page.evaluate(() => {
    clearInterval(window.__dance.timer);
    const m = window.__glade.spots['СР1'].mascot;
    return { ...window.__dance, timer: 0, x: m.x, y: m.y, angle: m.angle, dance: document.querySelector('[data-snow-glade]')?.dataset.dance ?? '' };
  });
  const parts = r.seq.filter(Boolean).join(',');
  check(parts === 'intro,loop,outro', `части танца: ${parts || '—'}`);
  check(r.dx <= 1.5 * r.cqw + 0.5 && r.dy <= 1.5 * r.cqw + 0.5, `фигура ушла от места: вбок ${(r.dx / r.cqw).toFixed(2)}, вверх ${(r.dy / r.cqw).toFixed(2)} сотых`);
  check(r.dance === '' && Math.abs(r.x - r.x0) < 0.5 && Math.abs(r.y - r.y0) < 0.5 && Math.abs(r.angle) < 0.5, `после танца: «${r.dance}», сдвиг ${(r.x - r.x0).toFixed(1)}, ${(r.y - r.y0).toFixed(1)}, наклон ${r.angle}`);
});

await scenario('мешок: просвет → конфеты внутрь → отъезд → танец → мешок растёт (порядок владельца 08.12)', async ({ check, open }) => {
  const page = await openGlade(open);
  await page.evaluate(() => {
    const p = window.__glade.spots['СР1'];
    const r = { phases: [], w0: p.sack.displayWidth, wBefore: [], wAfter: 0, open: false, numAtPourEnd: '' };
    window.__sack = r;
    const tick = () => {
      const d = document.querySelector('[data-snow-glade]')?.dataset ?? {};
      const ph = d.shot ?? '';
      if (r.phases.at(-1) !== ph) {
        if (r.phases.at(-1) === 'pour') r.numAtPourEnd = d.numbers ?? '';
        r.phases.push(ph);
      }
      if (p.open) r.open = true;
      if (['approach', 'pour', 'back', 'dance'].includes(ph)) r.wBefore.push(p.sack.displayWidth);
      if (ph === '' && r.phases.includes('grow')) r.wAfter = p.sack.displayWidth;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await payFor(page, '280000');
  await page.waitForFunction(() => document.querySelector('[data-snow-glade]')?.dataset.closeup === 'СР1', null, { timeout: 15000 });
  await settled(page).catch(() => {});
  const r = await page.evaluate(() => window.__sack);
  const order = r.phases.filter(Boolean).join(',');
  check(order === 'approach,pour,back,dance,grow', `шаги крупного плана: ${order || '—'}`);
  check(r.open, 'мешок не просвечивал');
  const spread = r.wBefore.length ? Math.max(...r.wBefore) - Math.min(...r.wBefore) : NaN;
  check(spread < 0.5 && Math.abs(r.wBefore[0] - r.w0) < 0.5, `до конца танца ширина мешка менялась: ${r.w0.toFixed(1)}, разброс ${spread.toFixed(1)}`);
  check(r.wAfter > r.w0 + 0.5, `мешок не вырос: ${r.w0.toFixed(1)} → ${r.wAfter.toFixed(1)}`);
  const k = await cardCandies(page);
  check(new RegExp(`СР1:${k}(,|$)`).test(r.numAtPourEnd), `к концу насыпания на поляне ${r.numAtPourEnd || '—'}, в карточке ${k}`);
});

await scenario('мешок: своя платёжка во время танца — сцена доигрывает, остаток — вторым крупным планом с числа после первого', async ({ check, open }) => {
  const page = await openGlade(open);
  await page.evaluate(() => {
    const r = { phases: [], nums: [] };
    window.__again = r;
    const tick = () => {
      const d = document.querySelector('[data-snow-glade]')?.dataset ?? {};
      const ph = d.shot ?? '';
      if (r.phases.at(-1) !== ph) {
        r.phases.push(ph);
        r.nums.push(/СР1:(\d+)/.exec(d.numbers ?? '')?.[1] ?? '');
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await payFor(page, '280000');
  await page.waitForFunction(() => document.querySelector('[data-snow-glade]')?.dataset.shot === 'dance', null, { timeout: 20000 });
  const first = await cardCandies(page);
  await payFor(page, '20000');
  await settled(page);
  const r = await page.evaluate(() => window.__again);
  const order = r.phases.filter(Boolean).join(',');
  check(order === 'approach,pour,back,dance,grow,approach,pour,back,dance,grow', `шаги: ${order || '—'}`);
  // второй крупный план начинается с числа после первого, а не с карточки и не с нуля
  const second = r.phases.indexOf('approach', 2);
  check(second > 0 && Number(r.nums[second]) === first, `второй крупный план начался с ${r.nums[second] ?? '—'}, после первого — ${first}`);
  const k = await cardCandies(page);
  check(k > first && new RegExp(`СР1:${k}(,|$)`).test((await glade(page)).numbers), `число на поляне ${(await glade(page)).numbers}, в карточке ${k} (после первой ${first})`);
});

await scenario('покой: раскрытая поляна — у каждой Снегурочки поза покоя хотя бы раз за 6 с', async ({ check, open }) => {
  const page = await openGlade(open);
  const seen = await page.evaluate(() => new Promise((done) => {
    const s = {};
    const t = setInterval(() => {
      for (const [g, p] of Object.entries(window.__glade.spots)) (s[g] ??= new Set()).add(String(p.mascot.frame.name));
    }, 100);
    setTimeout(() => {
      clearInterval(t);
      done(Object.fromEntries(Object.entries(s).map(([g, v]) => [g, [...v]])));
    }, 6000);
  }));
  const idle = Object.entries(seen).filter(([, v]) => !v.includes("1")).map(([g]) => g);
  check(Object.keys(seen).length === 6 && idle.length === 0, `без позы покоя за 6 с: ${idle.join(', ') || '—'} (${JSON.stringify(seen)})`);
});

// ── Снегурочки, часть 4а: кабинет — звук, прокрутка, зов, вне экрана ──
await scenario('свёрнуто: зов при неувиденном финале — сначала финал, потом свой крупный план', async ({ mock, check, open }) => {
  closeWeek1(mock);
  const page = await open('СР1', LAPTOP);
  await page.waitForSelector('[data-final-badge]:not([hidden])', { timeout: 30000 });
  await payFor(page, '280000');
  await page.waitForSelector('[data-glade-call]:not([hidden])', { timeout: 10000 });
  await page.click('[data-glade-call]');
  await page.waitForSelector(EXPANDED, { timeout: 10000 });
  await waitFinal(page, 'award');
  await waitFinal(page, '', 30000);
  const ok = await page.waitForFunction(() => document.querySelector('[data-snow-glade]')?.dataset.closeup === 'СР1', null, { timeout: 30000 }).then(() => true, () => false);
  check(ok, `после финала нет своего крупного плана: ${JSON.stringify(await glade(page))}`);
}, { realClock: false });

const SOUND_BTN = '[data-glade-head] [data-sound]';
/** Перезагрузка страницы и вход заново (PIN живёт только в памяти страницы). */
async function relogin(page, mock, group) {
  await page.reload();
  await page.selectOption('select', group);
  await page.fill('input[type=password]', mock.groupPins[group]);
  await page.click('button[type=submit]');
  await page.waitForSelector('.wallet', { timeout: 30000 });
}
const setHiddenOf = (page) => (hidden) => page.evaluate((on) => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (on ? 'hidden' : 'visible') });
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => on });
  document.dispatchEvent(new Event('visibilitychange'));
}, hidden);
const waitTrue = (page, fn, arg, timeout) => page.waitForFunction(fn, arg, { timeout }).then(() => true, () => false);

await scenario('звук: по умолчанию выключен, до нажатия нет AudioContext и запросов отрывков; включили — запомнено после перезагрузки; при своём крупном плане скачан sr1.mp3', async ({ mock, check, open }) => {
  const page = await openGlade(open);
  const music = [];
  page.on('request', (r) => { if (r.url().includes('/assets/snow/music/')) music.push(r.url().split('/').pop()); });
  check(await page.locator(SOUND_BTN).getAttribute('data-sound') === 'off', `кнопка звука до нажатия: ${await page.locator(SOUND_BTN).getAttribute('data-sound')}`);
  await payFor(page, '20000');
  await waitTrue(page, () => document.querySelector('[data-snow-glade]')?.dataset.closeup === 'СР1', null, 15000);
  await settled(page).catch(() => {});
  const created = await page.evaluate(() => window.__snowAudio?.created);
  check(created === false && music.length === 0, `до нажатия: движок создан ${created}, отрывки ${music.join(', ') || '—'}`);
  await page.click(SOUND_BTN);
  check(await page.locator(SOUND_BTN).getAttribute('data-sound') === 'on' && await page.evaluate(() => window.__snowAudio?.created) === true, 'после нажатия звук не включился');
  await relogin(page, mock, 'СР1');
  await expand(page);
  await page.waitForFunction(() => document.querySelector('[data-snow-glade]')?.dataset.zoom === '1.00', null, { timeout: 30000 });
  check(await page.locator(SOUND_BTN).getAttribute('data-sound') === 'on', 'после перезагрузки звук выключен');
  await payFor(page, '20000');
  await waitTrue(page, () => window.__snowAudio?.fetched.includes('assets/snow/music/sr1.mp3'), null, 15000);
  await page.waitForTimeout(500);
  check(music.includes('sr1.mp3') && music.every((m) => m === 'sr1.mp3'), `скачаны отрывки: ${music.join(', ') || '—'}`);
});

await scenario('звук: включили посреди крупного плана — песня вступает не с начала', async ({ check, open }) => {
  const page = await openGlade(open);
  await payFor(page, '280000');
  await page.waitForFunction(() => (document.querySelector('[data-snow-glade]')?.dataset.falling ?? '').includes('СР1'), null, { timeout: 15000 });
  await page.waitForTimeout(1500);
  await page.click(SOUND_BTN);
  await waitTrue(page, () => window.__snowAudio?.playing, null, 10000);
  const p = await page.evaluate(() => window.__snowAudio?.playing ?? null);
  check(p?.group === 'СР1' && p.offset > 0.5, `песня вступила: ${JSON.stringify(p)}`);
  if (OUT) await page.locator('.glade-wrap').screenshot({ path: `${OUT}/rg-поляна-звук-авторы.png` });
});

await scenario('звук: вкладку скрыли посреди крупного плана — тишина, очередь пуста, по возвращении zoom 1', async ({ mock, check, open }) => {
  const page = await openGlade(open, '&pollMs=1000');
  await page.click(SOUND_BTN);
  otherPay(mock, 'СР2', 20_000_000);
  otherPay(mock, 'СР5', 20_000_000);
  const playing = await waitTrue(page, () => window.__snowAudio?.playing?.group === 'СР2', null, 20000);
  check(playing, `песня СР2 не заиграла: ${JSON.stringify(await page.evaluate(() => window.__snowAudio))}`);
  const setHidden = setHiddenOf(page);
  await setHidden(true);
  await page.waitForTimeout(600);
  const hidden = await page.evaluate(() => ({ state: window.__snowAudio?.state, live: window.__snowAudio?.live }));
  check(hidden.state === 'suspended' && hidden.live === 0, `скрытая вкладка: звук ${hidden.state}, живых источников ${hidden.live}`);
  await page.evaluate(() => {
    // с первого мгновения после возвращения: не вступает ли старая песня
    window.__liveMax = 0;
    const tick = () => {
      window.__liveMax = Math.max(window.__liveMax, window.__snowAudio?.live ?? 0);
      requestAnimationFrame(tick);
    };
    document.addEventListener('visibilitychange', () => setTimeout(() => (window.__liveMax = Math.max(window.__liveMax, window.__snowAudio?.live ?? 0)), 0), { once: true });
    requestAnimationFrame(tick);
  });
  await setHidden(false);
  await page.waitForTimeout(800);
  const g = await glade(page);
  check(g.queue === '' && g.closeup === '' && g.zoom === 1, `по возвращении: ${JSON.stringify(g)}`);
  const a = await page.evaluate(() => ({ playing: window.__snowAudio?.playing ?? null, liveMax: window.__liveMax }));
  check(a.playing === null && a.liveMax === 0, `по возвращении звучит: ${JSON.stringify(a)}`);
});

await scenario('звук: «Свернуть» посреди крупного плана — тишина; снова раскрыли — старая песня не звучит', async ({ check, open }) => {
  const page = await openGlade(open);
  await page.click(SOUND_BTN);
  await payFor(page, '280000');
  const playing = await waitTrue(page, () => window.__snowAudio?.playing?.group === 'СР1', null, 20000);
  check(playing, `песня СР1 не заиграла: ${JSON.stringify(await page.evaluate(() => window.__snowAudio))}`);
  await page.click('[data-glade-collapse]');
  await page.waitForTimeout(600);
  const folded = await page.evaluate(() => ({ state: window.__snowAudio?.state, live: window.__snowAudio?.live }));
  check(folded.state === 'suspended' && folded.live === 0, `свёрнуто: звук ${folded.state}, живых источников ${folded.live}`);
  await page.evaluate(() => {
    window.__liveMax = 0;
    const tick = () => {
      window.__liveMax = Math.max(window.__liveMax, window.__snowAudio?.live ?? 0);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await expand(page);
  await page.waitForTimeout(800);
  const a = await page.evaluate(() => ({ playing: window.__snowAudio?.playing ?? null, liveMax: window.__liveMax }));
  check(a.playing === null && a.liveMax === 0, `после раскрытия звучит: ${JSON.stringify(a)}`);
});

await scenario('раскрыто: после своей платёжки страница едет к поляне', async ({ check, open }) => {
  const page = await openGlade(open);
  await page.evaluate(() => document.querySelector('[data-pay-form]').scrollIntoView({ block: 'start' }));
  await page.waitForTimeout(300);
  const top0 = await page.evaluate(() => document.querySelector('.glade-wrap').getBoundingClientRect().top);
  check(top0 > 50, `форма над поляной: верх поляны ${top0}`);
  await recordOwn(page, 'СР1');
  await page.evaluate(() => {
    const w = document.querySelector('.glade-wrap');
    const tick = () => {
      const top = w.getBoundingClientRect().top;
      if (window.__rec.today !== null && top >= -8 && top <= 8.5) window.__rec.wrapAt = performance.now();
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await payFor(page, '20000');
  await waitTrue(page, () => window.__rec.wrapAt != null, null, 5000);
  const r = await rec(page);
  check(r.wrapAt != null && r.wrapAt - r.today <= 1500, `поляна у верха окна через ${r.wrapAt == null ? '—' : Math.round(r.wrapAt - r.today)} мс после «Сегодня»`);
});

await scenario('свёрнуто: зов на миниатюре 10 с, нажатие — свой крупный план', async ({ check, open }) => {
  const page = await open('СР1', LAPTOP);
  await page.waitForSelector('[data-glade-group="СР1"] .num', { timeout: 30000 });
  await payFor(page, '20000');
  const shown = await waitTrue(page, () => !!document.querySelector('[data-glade-call]:not([hidden])'), null, 10000);
  check(shown, 'зова на миниатюре нет');
  if (shown) check(flat(await page.textContent('[data-glade-call]')) === 'Ваша Снегурочка пляшет — ⤢ посмотреть', `зов: «${flat(await page.textContent('[data-glade-call]'))}»`);
  if (OUT && shown) {
    await page.waitForTimeout(3800);
    await page.locator('[data-snow-block]').screenshot({ path: `${OUT}/rg-зов.png` });
  }
  await page.waitForTimeout(11000);
  check(await page.locator('[data-glade-call]:not([hidden])').count() === 0, 'зов висит дольше 10 с');
  await payFor(page, '20000');
  await page.waitForSelector('[data-glade-call]:not([hidden])', { timeout: 10000 });
  await page.click('[data-glade-call]');
  await page.waitForSelector(EXPANDED, { timeout: 10000 });
  const ok = await waitTrue(page, () => document.querySelector('[data-snow-glade]')?.dataset.closeup === 'СР1', null, 15000);
  check(ok, `после нажатия на зов нет своего крупного плана: ${JSON.stringify(await glade(page))}`);
});

await scenario('своя платёжка, пока поляна грузится — крупный план после загрузки', async ({ check, open }) => {
  const page = await open('СР1', LAPTOP);
  await page.waitForSelector('[data-glade-group="СР1"] .num', { timeout: 30000 });
  await page.route('**/src/snow/glade/game.ts*', async (r) => {
    await new Promise((ok) => setTimeout(ok, 2000));
    await r.continue();
  });
  const t0 = await page.textContent('[data-pay-today]');
  await page.click('[data-glade-expand]');
  await page.waitForSelector(EXPANDED, { timeout: 10000 });
  await payFor(page, '20000');
  await page.waitForFunction((t) => document.querySelector('[data-pay-today]')?.textContent !== t, t0, { timeout: 15000 });
  check(await page.evaluate(() => !window.__glade), 'поляна загрузилась раньше платёжки — задержка чанка не сработала');
  const ok = await waitTrue(page, () => document.querySelector('[data-snow-glade]')?.dataset.closeup === 'СР1', null, 20000);
  check(ok, `после загрузки нет своего крупного плана: ${JSON.stringify(await glade(page))}`);
});

await scenario('платёжка без целой конфеты — радость без камеры', async ({ check, open }) => {
  const page = await openGlade(open);
  const k0 = await cardCandies(page);
  const t0 = await page.textContent('[data-pay-today]');
  await page.evaluate(() => {
    const m = window.__glade.spots['СР1'].mascot;
    const r = { frames: [], closeups: [] };
    window.__cheer = r;
    r.t = setInterval(() => {
      r.frames.push(String(m.frame.name));
      r.closeups.push(document.querySelector('[data-snow-glade]')?.dataset.closeup ?? '');
    }, 40);
  });
  await payFor(page, '1');
  await page.waitForFunction((t) => document.querySelector('[data-pay-today]')?.textContent !== t, t0, { timeout: 15000 });
  await page.waitForTimeout(1500);
  const r = await page.evaluate(() => {
    clearInterval(window.__cheer.t);
    return window.__cheer;
  });
  check(await cardCandies(page) === k0, `платёжка 1 ₽ дала конфету: ${k0} → ${await cardCandies(page)}`);
  check(r.frames.includes('2'), `радости не было: кадры ${[...new Set(r.frames)].join(', ')}`);
  check(r.closeups.every((c) => c === ''), `камера поехала: ${[...new Set(r.closeups)].join(', ')}`);
});

await scenario('вне экрана: прокрутили к лавке — новый крупный план не начинается, вернулись — начинается', async ({ mock, check, open }) => {
  const page = await openGlade(open, '&pollMs=1000');
  await page.evaluate(() => {
    const w = document.querySelector('.glade-wrap');
    scrollTo(0, scrollY + w.getBoundingClientRect().bottom - innerHeight * 0.2);
  });
  await page.waitForTimeout(500);
  const vis = await page.evaluate(() => {
    const r = document.querySelector('.glade-wrap').getBoundingClientRect();
    return Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0)) / r.height;
  });
  check(vis < 1 / 3, `поляна видна на ${(vis * 100).toFixed(0)}% — прокрутить не удалось`);
  otherPay(mock, 'СР2', 20_000_000);
  await waitTrue(page, () => (document.querySelector('[data-snow-glade]')?.dataset.queue ?? '').includes('СР2'), null, 10000);
  await page.waitForTimeout(1000);
  const g = await glade(page);
  check(g.closeup === '' && g.queue.includes('СР2'), `вне экрана: ${JSON.stringify(g)}`);
  await page.evaluate(() => document.querySelector('.glade-wrap').scrollIntoView({ block: 'start' }));
  const ok = await waitTrue(page, () => document.querySelector('[data-snow-glade]')?.dataset.closeup === 'СР2', null, 5000);
  check(ok, `вернулись — крупного плана нет: ${JSON.stringify(await glade(page))}`);
});

await scenario('крупный план: мок с задержкой ответа (latencyMs 800) — своя не позже 1,5 с после «Сегодня»', async ({ check, open }) => {
  const page = await openGlade(open);
  const slow = await page.evaluate(() => performance.getEntriesByType('resource').filter((e) => e.name.includes('/exec')).map((e) => e.duration));
  check(slow.length > 0 && Math.min(...slow) >= 700, `задержка ответа мока не действует: ${slow.map(Math.round).join(', ')}`);
  await recordOwn(page, 'СР1');
  await payFor(page, '20000');
  await waitTrue(page, () => window.__rec?.closeup !== null, null, 20000);
  const r = await rec(page);
  check(r.today !== null && r.closeup !== null && r.closeup - r.today <= 1500, `камера к своей через ${r.closeup === null || r.today === null ? '—' : Math.round(r.closeup - r.today)} мс после «Сегодня»`);
}, { latencyMs: 800 });

// ── Снегурочки, часть 4б: реплики ──
const { LINES } = await server.ssrLoadModule('/src/snow/lines/lines.ts');
/** id реплик, которые может сказать Снегурочка группы `g` по одному из поводов. */
const lineIds = (triggers, g = null) => new Set(LINES.filter((l) => l.triggers.some((t) => triggers.includes(t)) && (!g || !l.group || l.group === g)).map((l) => l.id));
/** Пишет в странице каждый кадр, пока видно облачко: реплика, её коробка в мире, камера, крупный план. */
function recordLines(page) {
  return page.evaluate(() => {
    const rec = { frames: [], said: [] };
    window.__lines = rec;
    const t0 = performance.now();
    const tick = () => {
      const d = document.querySelector('[data-snow-glade]')?.dataset ?? {};
      const t = Math.round(performance.now() - t0);
      if (d.line) {
        rec.frames.push({ t, line: d.line, box: d.lineBox, head: d.lineHead, cam: d.cam, zoom: Number(d.zoom), closeup: d.closeup ?? '', final: d.final ?? '' });
        if (rec.said.at(-1)?.line !== d.line) rec.said.push({ t, line: d.line, closeup: d.closeup ?? '', zoom: Number(d.zoom) });
      } else if (rec.said.length && rec.said.at(-1).line !== '') rec.said.push({ t, line: '' });
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}
const linesRec = (page) => page.evaluate(() => window.__lines);
const spoken = (r) => r.said.filter((s) => s.line);
const lineOf = (s) => ({ g: s.line.split(':')[0], id: Number(s.line.split(':')[1]) });
/** Коробка облачка внутри видимого прямоугольника камеры (допуск 1 px). */
function boxInside(f) {
  const [x, y, w, h] = f.box.split(',').map(Number);
  const [vx, vy, vw, vh] = f.cam.split(',').map(Number);
  return x >= vx - 1 && y >= vy - 1 && x + w <= vx + vw + 1 && y + h <= vy + vh + 1;
}
/** Голова говорящей в кадре, облачко над ней (хвостик к голове). */
function headUnder(f) {
  const [, y, , h] = f.box.split(',').map(Number);
  const [ax, ay] = f.head.split(',').map(Number);
  const [vx, vy, vw, vh] = f.cam.split(',').map(Number);
  return ax >= vx && ax <= vx + vw && ay >= vy && ay <= vy + vh && y + h <= ay + 1;
}
/** Диалог дня уже был сегодня (дата сервера мока): реплики — только по своим поводам. */
async function skipGreet(page, mock) {
  const day = (await snapshotOf(mock)).serverNow.slice(0, 10);
  await page.evaluate((d) => localStorage.setItem('snowGreet', d), day);
}

await scenario('реплика: своя платёжка — облачко в начале крупного плана, целиком в кадре', async ({ check, open }) => {
  const page = await openGlade(open);
  await recordOwn(page, 'СР1');
  await recordLines(page);
  await payFor(page, '20000');
  await waitTrue(page, () => window.__rec?.zoom !== null, null, 15000);
  const got = await waitTrue(page, () => window.__lines.said.some((s) => s.line && s.closeup === 'СР1'), null, 4000);
  if (OUT && got) await page.waitForTimeout(600).then(() => page.locator('[data-snow-glade]').screenshot({ path: `${OUT}/rg-реплика-крупный-план.png` }));
  await waitTrue(page, () => !document.querySelector('[data-snow-glade]')?.dataset.line, null, 5000);
  const r = await linesRec(page);
  const first = spoken(r).find((s) => s.closeup === 'СР1');
  check(got && first, `в крупном плане своей группы нет облачка: ${JSON.stringify(r.said)}`);
  if (first) {
    const { id } = lineOf(first);
    check(lineIds(['charge', 'near', 'plan', 'over']).has(id), `в начале крупного плана не реплика начисления: № ${id}`);
    const zoomed = r.frames.filter((f) => f.zoom >= 1.79 && f.closeup === 'СР1');
    const out = zoomed.filter((f) => !boxInside(f));
    check(zoomed.length > 10 && out.length === 0, `облачко вне кадра в ${out.length} из ${zoomed.length} кадров: ${JSON.stringify(out[0] ?? null)}`);
    // облачко живёт в мире поляны и приближается вместе с ним (спека части 4, раздел 6)
    const small = zoomed.filter((f) => Number(f.box.split(',')[3]) < 2.5 * Number(f.cam.split(',')[4]) / 100);
    check(zoomed.length > 0 && small.length === 0, `облачко в крупном плане не приближено: высота ${zoomed[0]?.box.split(',')[3]} при сотой ширины ${Number(zoomed[0]?.cam.split(',')[4]) / 100}`);
  }
});

await scenario('реплика: платёжка через 150 % — перевыполнение; после «Убрать последнюю» и снова — не повторяется', async ({ check, open }) => {
  const page = await openGlade(open);
  const k0 = await cardCandies(page);
  check(k0 < 150, `у СР1 в демо уже ${k0} конфет — порог 150 не пересечь`);
  await recordLines(page);
  await payFor(page, '9000000');
  const got = await waitTrue(page, () => window.__lines.said.some((s) => s.line && s.closeup === 'СР1'), null, 15000);
  if (OUT && got) await page.waitForTimeout(600).then(() => page.locator('[data-snow-glade]').screenshot({ path: `${OUT}/rg-реплика-150.png` }));
  const k1 = await cardCandies(page);
  check(k1 >= 150, `после платёжки у СР1 ${k1} конфет — не 150`);
  const first = spoken(await linesRec(page)).find((s) => s.closeup === 'СР1');
  check(got && first && lineIds(['over'], 'СР1').has(lineOf(first).id), `в крупном плане не реплика перевыполнения: ${JSON.stringify(first ?? null)}`);
  await settled(page).catch(() => {});
  await page.waitForTimeout(4000);
  await removeLast(page);
  await page.waitForFunction((k) => Number((/🍬 (\d+)/.exec(document.querySelector('[data-snow-card]')?.textContent ?? '') ?? [])[1]) < k, k1, { timeout: 15000 });
  await settled(page).catch(() => {});
  await recordLines(page);
  await payFor(page, '9000000');
  await waitTrue(page, () => document.querySelector('[data-snow-glade]')?.dataset.closeup === 'СР1', null, 15000);
  await page.waitForTimeout(3000);
  const again = spoken(await linesRec(page)).filter((s) => s.closeup === 'СР1').map((s) => lineOf(s).id);
  check(!again.some((id) => lineIds(['over', 'plan', 'near']).has(id)), `порог прозвучал второй раз за неделю: ${again.join(', ')}`);
});

await scenario('реплика: тишина — одна реплика на общем плане', async ({ mock, check, open }) => {
  const page = await open('СР1', LAPTOP);
  await skipGreet(page, mock);
  await expand(page);
  await settled(page).catch(() => {});
  await recordLines(page);
  await page.evaluate(() => { window.__glade.quietMs = 1500; });
  const got = await waitTrue(page, () => window.__lines.said.some((s) => s.line), null, 6000);
  if (OUT && got) await page.waitForTimeout(600).then(() => page.locator('[data-snow-glade]').screenshot({ path: `${OUT}/rg-реплика-тишина.png` }));
  const r = spoken(await linesRec(page));
  check(got, 'тишина 1,5 с — облачка нет');
  const quiet = lineIds(['quiet']);
  for (const s of r) {
    check(s.closeup === '' && s.zoom === 1, `реплика тишины не на общем плане: ${JSON.stringify(s)}`);
    const { g, id } = lineOf(s);
    check(quiet.has(id), `не реплика тишины: № ${id}`);
    const l = LINES[id - 1];
    check(!l.group || l.group === g, `реплика № ${id} в характере ${l.group} — у ${g}`);
  }
});

await scenario('реплика: «Свернуть» посреди диалога дня — после раскрытия ни облачка, ни остатка диалога', async ({ check, open }) => {
  const page = await open('СР1', LAPTOP);
  await expand(page);
  const got = await waitTrue(page, () => !!document.querySelector('[data-snow-glade]')?.dataset.line, null, 15000);
  check(got, 'диалога дня не дождались');
  await page.click('[data-glade-collapse]');
  await page.waitForTimeout(800);
  await expand(page);
  await page.waitForTimeout(400);
  const line = await page.evaluate(() => document.querySelector('[data-snow-glade]')?.dataset.line ?? null);
  check(line === '', `после «Свернуть» и «Развернуть» облачко: «${line}»`);
  // свёрнутая сцена спит: облачко гасится при раскрытии, запись — после него
  await recordLines(page);
  await page.waitForTimeout(4500);
  const later = spoken(await linesRec(page));
  check(later.length === 0, `остаток диалога после раскрытия: ${later.map((x) => x.line).join(', ')}`);
});

await scenario('реплика: соседка говорит, только когда её голова и облачко в кадре крупного плана (ТВ, платёжка СР6)', async ({ mock, check, open }) => {
  const page = await open('СР1', { width: 1920, height: 1080 }, '&pollMs=1000');
  await skipGreet(page, mock);
  await expand(page);
  await settled(page).catch(() => {});
  // случайность — всегда «соседка, первая по порядку групп»
  await page.evaluate(() => { Math.random = () => 0.1; });
  await recordLines(page);
  otherPay(mock, 'СР6', 5_000_000);
  const got = await waitTrue(page, () => window.__lines.said.some((s) => s.line && s.closeup === 'СР6'), null, 15000);
  check(got, 'в крупном плане СР6 нет облачка');
  await waitTrue(page, () => !document.querySelector('[data-snow-glade]')?.dataset.line, null, 5000);
  const r = await linesRec(page);
  const zoomed = r.frames.filter((f) => f.zoom >= 1.79 && f.closeup === 'СР6');
  const bad = zoomed.filter((f) => !headUnder(f));
  check(zoomed.length > 10 && bad.length === 0, `говорящая без головы в кадре или облачко не над ней: ${bad.length} из ${zoomed.length}: ${JSON.stringify(bad[0] ?? null)}`);
});

await scenario('реплика: своя платёжка во время чужого крупного плана — у своей своя реплика', async ({ mock, check, open }) => {
  const page = await open('СР1', LAPTOP, '&pollMs=1000');
  await skipGreet(page, mock);
  await expand(page);
  await settled(page).catch(() => {});
  await recordLines(page);
  otherPay(mock, 'СР2', 20_000_000);
  const foreign = await waitTrue(page, () => window.__lines.said.some((s) => s.line && s.closeup === 'СР2'), null, 15000);
  check(foreign, 'в чужом крупном плане нет реплики');
  await payFor(page, '20000');
  const own = await waitTrue(page, () => window.__lines.said.some((s) => s.line && s.closeup === 'СР1'), null, 15000);
  check(own, `в своём крупном плане реплики нет: ${JSON.stringify((await linesRec(page)).said)}`);
});

await scenario('реплика: телефон — облачко в кадре и над головой на общем и крупном плане', async ({ mock, check, open }) => {
  const page = await open('СР1', PHONE);
  await skipGreet(page, mock);
  await expand(page);
  await settled(page).catch(() => {});
  await recordLines(page);
  await page.evaluate(() => { window.__glade.quietMs = 1000; });
  const quiet = await waitTrue(page, () => window.__lines.said.some((s) => s.line), null, 6000);
  check(quiet, 'тишина на телефоне — облачка нет');
  if (OUT && quiet) await page.waitForTimeout(600).then(() => page.screenshot({ path: `${OUT}/rg-телефон-реплика.png` }));
  await page.evaluate(() => { window.__glade.quietMs = null; });
  await waitTrue(page, () => !document.querySelector('[data-snow-glade]')?.dataset.line, null, 5000);
  await payFor(page, '20000');
  const got = await waitTrue(page, () => window.__lines.said.some((s) => s.line && s.closeup === 'СР1'), null, 15000);
  check(got, 'в крупном плане на телефоне нет облачка');
  if (OUT && got) await page.waitForTimeout(600).then(() => page.screenshot({ path: `${OUT}/rg-телефон-реплика-крупный-план.png` }));
  await waitTrue(page, () => !document.querySelector('[data-snow-glade]')?.dataset.line, null, 5000);
  const r = await linesRec(page);
  const out = r.frames.filter((f) => (f.zoom === 1 || f.zoom >= 1.79) && !boxInside(f));
  check(r.frames.length > 10 && out.length === 0, `облачко вне кадра: ${out.length} из ${r.frames.length}: ${JSON.stringify(out[0] ?? null)}`);
  const lifted = r.frames.filter((f) => (f.zoom === 1 || f.zoom >= 1.79) && !headUnder(f));
  check(lifted.length === 0, `облачко не над головой: ${lifted.length} из ${r.frames.length}: ${JSON.stringify(lifted[0] ?? null)}`);
});

await scenario('реплика: неделя ждёт итогов — ни диалога, ни тишины; итоги подвели — после финала диалог', async ({ mock, check, open }) => {
  mock.backend.advance(Date.parse('2026-12-14T10:00:00+03:00') - mock.backend.now());
  const page = await open('СР1', LAPTOP, '&pollMs=1000');
  await recordLines(page);
  await expand(page);
  await page.waitForFunction(() => window.__glade?.view?.phase === 'awaiting', null, { timeout: 30000 });
  await page.evaluate(() => { window.__glade.quietMs = 1000; });
  await page.waitForTimeout(6000);
  const early = spoken(await linesRec(page));
  check(early.length === 0, `пока неделя ждёт итогов — реплики: ${early.map((x) => x.line).join(', ')}`);
  await page.evaluate(() => { window.__glade.quietMs = null; });
  const closed = mock.backend.post({ action: 'closeWeek', pin: MOCK_ADMIN_PIN, week: '1' });
  check(closed.ok, `closeWeek: ${JSON.stringify(closed)}`);
  await waitFinal(page, 'award');
  await waitFinal(page, '', 30000);
  await recordLines(page);
  const got = await waitTrue(page, () => window.__lines.said.some((s) => s.line), null, 20000);
  check(got, 'после итогов диалога дня нет');
  await page.waitForTimeout(12000);
  checkDialog(check, spoken(await linesRec(page)), 'после итогов');
}, { realClock: false });

/** Диалог дня из записи: 2–3 реплики разных Снегурочек, первая «начинает», остальные «отвечают». */
function checkDialog(check, said, where) {
  const lines = said.map(lineOf);
  const openers = new Set(LINES.filter((l) => l.triggers.includes('greet') && l.role !== 'reply').map((l) => l.id));
  const replies = new Set(LINES.filter((l) => l.triggers.includes('greet') && l.role !== 'opener').map((l) => l.id));
  check(lines.length >= 2 && lines.length <= 3, `${where}: в диалоге ${lines.length} реплик: ${said.map((s) => s.line).join(', ')}`);
  check(new Set(lines.map((l) => l.g)).size === lines.length, `${where}: говорят не разные Снегурочки: ${said.map((s) => s.line).join(', ')}`);
  check(lines.length > 0 && openers.has(lines[0].id) && lines.slice(1).every((l) => replies.has(l.id)), `${where}: не диалог дня: ${said.map((s) => s.line).join(', ')}`);
}
await scenario('реплика: первое раскрытие за день — диалог 2–3 разных Снегурочек; второе — без диалога', async ({ check, open }) => {
  const page = await open('СР1', LAPTOP);
  await recordLines(page);
  await expand(page);
  const got = await waitTrue(page, () => window.__lines.said.filter((s) => s.line).length >= 1, null, 15000);
  check(got, 'после первого раскрытия за день диалога нет');
  if (OUT && got) await page.waitForTimeout(600).then(() => page.locator('[data-snow-glade]').screenshot({ path: `${OUT}/rg-диалог-дня.png` }));
  await page.waitForTimeout(12500);
  const said = spoken(await linesRec(page));
  checkDialog(check, said, 'кабинет');
  for (const s of said) check(s.closeup === '' && s.zoom === 1, `реплика диалога не на общем плане: ${JSON.stringify(s)}`);
  await page.click('[data-glade-collapse]');
  await page.waitForTimeout(500);
  await recordLines(page);
  await expand(page);
  await page.waitForTimeout(6000);
  const again = spoken(await linesRec(page));
  check(again.length === 0, `второе раскрытие за день — снова реплики: ${again.map((s) => s.line).join(', ')}`);
});

await scenario('реплика: первый показ дня при неувиденном финале — диалог после финала', async ({ mock, check, open }) => {
  closeWeek1(mock);
  const page = await open('СР1', LAPTOP);
  await recordLines(page);
  await expand(page);
  await waitFinal(page, 'award');
  await waitFinal(page, '', 30000);
  const got = await waitTrue(page, () => window.__lines.said.some((s) => s.line), null, 20000);
  await page.waitForTimeout(8000);
  const r = await linesRec(page);
  const during = r.frames.filter((f) => f.final);
  check(during.length === 0, `облачко во время финала: ${JSON.stringify(during[0] ?? null)}`);
  check(got, 'после финала диалога дня нет');
  checkDialog(check, spoken(r), 'после финала');
}, { realClock: false });

await browser.close();
await server.close();
if (failures.length) {
  console.log(`\nПровалы (${failures.length}):`);
  for (const f of failures) console.log(`  ✗ ${f}`);
  process.exit(1);
}
console.log('\nСтраница РГ: всё в порядке');
