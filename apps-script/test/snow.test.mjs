import { describe, test, expect } from 'vitest';
import { loadBackend, TEST_ADMIN_PIN as PIN } from './gas-harness.mjs';
import { SNOW_WEEKS } from '../../src/engine/config';

// «Сегодня» — 2026-12-10, 10:00 по Москве; все ФИО и планы вымышленные. Суммы — в копейках.
const DAY = '2026-12-10';
const YESTERDAY = '2026-12-09';
const admin = (b, action, extra = {}) => b.post({ action, pin: PIN, ...extra });
const bad = { ok: false, error: 'bad_request' };
let n = 0;
const ref = () => `s${++n}`;
const row = (invoice, group, amount, date = YESTERDAY) => ({ date, group, author: 'Тестов Тест', invoice, ...(amount === undefined ? {} : { amount }) });
const EMPTY_SNOW = { plans: { 1: {}, 2: {}, 3: {} }, threshold: { 1: null, 2: null, 3: null }, closed: {} };

function setup() {
  const b = loadBackend({ startAt: Date.parse(`${DAY}T10:00:00+03:00`) });
  admin(b, 'setStaff', { staff: [{ name: 'Тестов Тест', group: 'СР1' }] });
  const { groupPins } = admin(b, 'setGroupPins');
  const rg = (group, action, extra = {}) => b.post({ action, group, groupPin: groupPins[group], ...extra });
  const pay = (amount, group = 'СР1') => rg(group, 'addPayment', { delta: 1, amount, ref: ref() });
  const undo = (group = 'СР1') => rg(group, 'addPayment', { delta: -1, ref: ref() });
  const load = (rows) => admin(b, 'importPayments', { from: YESTERDAY, to: YESTERDAY, rows });
  return { b, rg, groupPins, pay, undo, load };
}

describe('импорт оплат с суммами', () => {
  test('импорт: сумма строки в листе, без суммы — пустая клетка', () => {
    const { b, load } = setup();
    expect(load([row('A-1', 'СР1', 490_000), row('A-2', 'СР1')]).ok).toBe(true);
    expect(b.run('readRows_', 'Payments')).toEqual([
      [YESTERDAY, 'СР1', 'Тестов Тест', 'A-1', '490000'],
      [YESTERDAY, 'СР1', 'Тестов Тест', 'A-2', ''],
    ]);
  });

  test.each([-1, 1.5, '5', 100_000_000_001, null])('импорт: сумма %j — весь файл bad_request, ничего не записано', (amount) => {
    const { b, load } = setup();
    expect(load([row('A-1', 'СР1', 100), row('A-2', 'СР1', amount)])).toEqual(bad);
    expect(b.run('readRows_', 'Payments')).toEqual([]);
  });

  test('повторная загрузка тех же счетов с суммами: оплаты, предварительные и Гринч те же (замысел 6.3)', () => {
    const { b, pay, load } = setup();
    pay(100_000);
    load([row('A-1', 'СР1'), row('B-1', 'СР5')]);
    const a = b.get();
    b.advance(60 * 60_000);
    load([row('A-1', 'СР1', 150_000), row('B-1', 'СР5', 20_000)]);
    const c = b.get();
    // время загрузки (когда загорелась гирлянда) повтор не сдвигает: иначе Гринч передумал бы задним числом
    expect([c.payments, c.provisional, c.lastPaymentAt, c.paymentImports]).toEqual([a.payments, a.provisional, a.lastPaymentAt, a.paymentImports]);
    expect(a.paymentImports).toHaveLength(1);
    expect(a.money[0].unknown).toBeGreaterThan(0);
    expect(c.money.some((m) => 'unknown' in m)).toBe(false);
  });
});

describe('планы и пороги Снегурочек', () => {
  test('setSnow: планы и пороги в снимке; пустое = не задано; closed не трогается', () => {
    const { b } = setup();
    expect(b.get().snow).toEqual(EMPTY_SNOW);
    expect(admin(b, 'setSnow', { plans: { 1: { СР1: 34_567_800, СР2: null } }, threshold: { 1: 70 } })).toMatchObject({ ok: true, version: expect.any(Number) });
    expect(b.get().snow).toEqual({ plans: { 1: { СР1: 34_567_800 }, 2: {}, 3: {} }, threshold: { 1: 70, 2: null, 3: null }, closed: {} });
    const stored = JSON.parse(b.run('readSettings_').snow);
    b.run('bump_', { snow: JSON.stringify({ ...stored, closed: { 1: { x: 1 } } }) });
    admin(b, 'setSnow', { plans: { 2: { СР5: 100 } }, threshold: {} });
    expect(b.get().snow).toEqual({ plans: { 1: {}, 2: { СР5: 100 }, 3: {} }, threshold: { 1: null, 2: null, 3: null }, closed: { 1: { x: 1 } } });
  });

  test('setSnow: только админ', () => {
    const { b, rg } = setup();
    expect(rg('СР1', 'setSnow', { plans: { 1: { СР1: 1 } } }).error).toBe('invalid_pin');
    expect(b.post({ action: 'setSnow', pin: '000000', plans: { 1: { СР1: 1 } } }).error).toBe('invalid_pin');
    expect(b.get().snow).toEqual(EMPTY_SNOW);
  });

  test.each([
    { plans: { 4: {} } }, { plans: { 1: { СР4: 1 } } }, { plans: { 1: { СР1: -1 } } }, { plans: { 1: { СР1: 1.5 } } },
    { plans: { 1: { СР1: '1' } } }, { plans: { 1: { СР1: 100_000_000_001 } } }, { plans: { 1: [] } }, { plans: [] },
    { threshold: { 1: 301 } }, { threshold: { 1: -1 } }, { threshold: { 1: 50.5 } }, { threshold: { 4: 1 } }, { threshold: [] },
  ])('setSnow %j — bad_request', (body) => {
    const { b } = setup();
    expect(admin(b, 'setSnow', body)).toEqual(bad);
    expect(b.get().snow).toEqual(EMPTY_SNOW);
  });
});

describe('рубли в снимке', () => {
  test('money: рубли по дню и группе — файл и предварительные', () => {
    const { b, pay, load } = setup();
    load([row('A-1', 'СР1', 100_000), row('A-2', 'СР1', 50_000), row('B-1', 'СР5')]);
    pay(300_000);
    expect(b.get().money).toEqual([
      { date: YESTERDAY, group: 'СР1', kop: 150_000 },
      { date: YESTERDAY, group: 'СР5', kop: 0, unknown: 1 },
      { date: DAY, group: 'СР1', kop: 300_000 },
    ]);
  });

  test('money: день без рублей не отдаётся', () => {
    const { b, rg } = setup();
    rg('СР1', 'addPayment', { delta: 1, ref: ref() });
    expect(b.get().money).toEqual([]);
  });

  test('paymentEntries: сегодняшние записи РГ, которые можно убрать', () => {
    const { b, pay, undo } = setup();
    pay(100);
    pay(200);
    undo();
    const [first] = b.get().paymentEntries;
    expect(b.get().paymentEntries).toEqual([{ group: 'СР1', at: `${DAY}T10:00:00+03:00`, kop: 100 }]);
    expect(Object.keys(first).sort()).toEqual(['at', 'group', 'kop']);
    admin(b, 'setProvisional', { date: DAY, group: 'СР1', count: 1, amount: 500 });
    expect(b.get().paymentEntries).toEqual([]);
    pay(300);
    pay(400, 'СР5');
    expect(b.get().paymentEntries.map((e) => [e.group, e.kop])).toEqual([['СР1', 300], ['СР5', 400]]);
    b.advance(24 * 3600 * 1000);
    expect(b.get().paymentEntries).toEqual([]);
  });
});

describe('итог недели Снегурочек (часть 3)', () => {
  const people = { СР1: 'Тестов Тест', СР9: 'Пробов Проб' };
  const r = (date, group, invoice, amount) => ({ date, group, author: people[group], invoice, amount });
  const WEEK1 = [r('2026-12-08', 'СР1', 'A-1', 600_000), r('2026-12-13', 'СР1', 'A-2', 100_000), r('2026-12-10', 'СР9', 'B-1', 500_000)];
  const KOP0 = { СР1: 0, СР2: 0, СР3: 0, СР5: 0, СР6: 0, СР9: 0 };

  /** Сервер «сегодня» = `day` 10:00 Москвы; у двух групп планы недели 1, порог 50 %. */
  function at(day) {
    const b = loadBackend({ startAt: Date.parse(`${day}T10:00:00+03:00`) });
    admin(b, 'setStaff', { staff: Object.entries(people).map(([group, name]) => ({ name, group })) });
    admin(b, 'setSnow', { plans: { 1: { СР1: 1_000_000, СР9: 2_000_000 } }, threshold: { 1: 50 } });
    const imp = (from, to, rows, extra = {}) => admin(b, 'importPayments', { from, to, rows, ...extra });
    return { b, imp, closed: () => b.get().snow.closed };
  }

  test('недели сервера совпадают с календарём игры', () => {
    const { b } = at('2026-12-14');
    expect(b.run('snowWeekDates_')).toEqual(Object.fromEntries(SNOW_WEEKS.map((w) => [String(w.n), [w.from, w.to]])));
  });

  test('импорт, покрывающий воскресенье, замораживает неделю: копейки групп, планы и порог на этот момент', () => {
    const { imp, closed } = at('2026-12-14');
    expect(imp('2026-12-07', '2026-12-13', WEEK1).ok).toBe(true);
    expect(closed()).toEqual({
      1: { at: expect.any(String), through: '2026-12-13', kop: { ...KOP0, СР1: 700_000, СР9: 500_000 }, plans: { СР1: 1_000_000, СР9: 2_000_000 }, threshold: 50 },
    });
  });

  test('импорт без воскресенья и пробный импорт не закрывают неделю', () => {
    const { imp, closed } = at('2026-12-14');
    imp('2026-12-07', '2026-12-12', WEEK1.slice(0, 1));
    expect(closed()).toEqual({});
    imp('2026-12-07', '2026-12-13', WEEK1, { dryRun: true });
    expect(closed()).toEqual({});
  });

  test('поздняя загрузка и правки замороженный итог не меняют', () => {
    const { b, imp, closed } = at('2026-12-14');
    imp('2026-12-07', '2026-12-13', WEEK1);
    const frozen = closed();
    b.advance(60_000);
    imp('2026-12-13', '2026-12-13', [r('2026-12-13', 'СР1', 'A-2', 900_000)]);
    admin(b, 'setSnow', { plans: { 1: { СР1: 5 } }, threshold: { 1: 0 } });
    expect(closed()).toEqual(frozen);
  });

  test('«Подвести неделю»: до конца воскресенья — отказ; после — перезапись по текущим данным', () => {
    expect(admin(at('2026-12-13').b, 'closeWeek', { week: '1' })).toEqual(bad);
    const { b, imp, closed } = at('2026-12-14');
    imp('2026-12-07', '2026-12-13', WEEK1);
    const first = closed()['1'];
    b.advance(60_000);
    imp('2026-12-13', '2026-12-13', [r('2026-12-13', 'СР1', 'A-2', 900_000)]);
    expect(admin(b, 'closeWeek', { week: '1' })).toMatchObject({ ok: true, version: expect.any(Number) });
    const again = closed()['1'];
    expect(again.kop.СР1).toBe(1_500_000);
    expect(again.at).not.toBe(first.at);
  });

  test('«Подвести неделю» без загрузок — нули групп; неделя 2 в понедельник 14.12 — отказ', () => {
    const { b, closed } = at('2026-12-14');
    expect(admin(b, 'closeWeek', { week: '1' }).ok).toBe(true);
    expect(closed()['1']).toMatchObject({ kop: KOP0, through: null, threshold: 50 });
    expect(admin(b, 'closeWeek', { week: '2' })).toEqual(bad);
  });

  test.each([{ week: '4' }, { week: 1 }, {}])('«Подвести неделю» %j — bad_request', (body) => {
    expect(admin(at('2026-12-28').b, 'closeWeek', body)).toEqual(bad);
  });

  test('«Подвести неделю»: только админ', () => {
    const { b } = at('2026-12-14');
    expect(b.post({ action: 'closeWeek', pin: '000000', week: '1' }).error).toBe('invalid_pin');
    expect(b.get().snow.closed).toEqual({});
  });
});
