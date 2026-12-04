import { describe, test, expect } from 'vitest';
import { loadBackend, TEST_ADMIN_PIN as PIN } from './gas-harness.mjs';

// «Сегодня» — 2026-12-10, 10:00 по Москве; все ФИО вымышленные. Суммы — в копейках.
const DAY = '2026-12-10';
const admin = (b, action, extra = {}) => b.post({ action, pin: PIN, ...extra });
const bad = { ok: false, error: 'bad_request' };
let n = 0;
const ref = () => `m${++n}`;

function setup() {
  const b = loadBackend({ startAt: Date.parse(`${DAY}T10:00:00+03:00`) });
  admin(b, 'setStaff', { staff: [{ name: 'Иванов Иван', group: 'СР1' }] });
  const { groupPins } = admin(b, 'setGroupPins');
  const rg = (group, action, extra = {}) => b.post({ action, group, groupPin: groupPins[group], ...extra });
  const prov = () => b.run('readRows_', 'Provisional');
  const log = () => admin(b, 'getPrivate').paymentLog;
  const pay = (amount) => rg('СР1', 'addPayment', { delta: 1, ...(amount === undefined ? {} : { amount }), ref: ref() });
  const undo = () => rg('СР1', 'addPayment', { delta: -1, ref: ref() });
  const edit = (extra) => admin(b, 'setProvisional', { date: DAY, group: 'СР1', ...extra });
  return { b, rg, prov, log, pay, undo, edit };
}

describe('платёжка РГ с суммой', () => {
  test('платёжка с суммой: число +1, рубли дня +сумма, сумма в журнале', () => {
    const { prov, log, pay } = setup();
    expect(pay(1_250_000)).toMatchObject({ ok: true, count: 1, kop: 1_250_000 });
    expect(pay(890_000)).toMatchObject({ count: 2, kop: 2_140_000 });
    expect(prov()).toEqual([[DAY, 'СР1', '2', '2140000']]);
    expect(log().map((e) => e.amount)).toEqual([1_250_000, 890_000]);
  });

  test.each([0, -1, 1.5, '100', 1_000_000_001, null])('сумма %j — bad_request', (amount) => {
    const { prov, log, pay } = setup();
    expect(pay(amount)).toEqual(bad);
    expect([prov(), log()]).toEqual([[], []]);
  });

  test('без суммы (старый кабинет) — платёжка с 0 ₽', () => {
    const { prov, log, pay } = setup();
    expect(pay()).toMatchObject({ ok: true, count: 1, kop: 0 });
    expect(prov()).toEqual([[DAY, 'СР1', '1', '0']]);
    expect(log()[0]).toMatchObject({ source: 'rg', delta: 1, amount: 0 });
  });

  test('«убрать последнюю» снимает последнюю запись РГ с её суммой', () => {
    const { log, pay, undo } = setup();
    pay(100_000);
    pay(200_000);
    expect(undo()).toMatchObject({ ok: true, count: 1, kop: 100_000 });
    expect(log().at(-1)).toMatchObject({ delta: -1, amount: -200_000, source: 'rg' });
    pay(300_000);
    undo();
    expect(undo()).toMatchObject({ ok: true, count: 0, kop: 0 });
    expect(undo()).toEqual(bad);
  });

  test('после правки координатора раннюю снять нельзя, позднюю можно', () => {
    const { pay, undo, edit } = setup();
    pay(100_000);
    expect(edit({ count: 3, amount: 500_000 }).ok).toBe(true);
    expect(undo()).toEqual(bad);
    expect(pay(200_000)).toMatchObject({ count: 4, kop: 700_000 });
    expect(undo()).toMatchObject({ ok: true, count: 3, kop: 500_000 });
    expect(undo()).toEqual(bad);
  });

  test('координатор поменял только рубли — это тоже правка дня', () => {
    const { log, pay, undo, edit } = setup();
    pay(100_000);
    edit({ count: 1, amount: 777 });
    expect(log().at(-1)).toMatchObject({ source: 'admin', delta: 0, amount: -99_223 });
    expect(undo()).toEqual(bad);
  });

  test('число задал только координатор — РГ убрать не может (было можно: меняется поведение старого кабинета)', () => {
    const { prov, edit, undo } = setup();
    edit({ count: 2 });
    expect(undo()).toEqual(bad);
    expect(prov()).toEqual([[DAY, 'СР1', '2', '0']]);
  });

  test('повтор ref — без изменений, сумма дня в ответе', () => {
    const { b, rg } = setup();
    const r = ref();
    rg('СР1', 'addPayment', { delta: 1, amount: 100_000, ref: r });
    const v = b.get().version;
    expect(rg('СР1', 'addPayment', { delta: 1, amount: 100_000, ref: r })).toEqual({ ok: true, version: v, count: 1, kop: 100_000, duplicate: true });
    expect(b.get().version).toBe(v);
  });
});

describe('правка дня координатором', () => {
  test('правка дня: число и рубли; без amount рубли прежние', () => {
    const { prov, log, pay, edit } = setup();
    pay(100_000);
    edit({ count: 2, amount: 300_000 });
    expect(prov()).toEqual([[DAY, 'СР1', '2', '300000']]);
    expect(log().at(-1)).toMatchObject({ source: 'admin', delta: 1, amount: 200_000 });
    edit({ count: 3 });
    expect(prov()).toEqual([[DAY, 'СР1', '3', '300000']]);
    expect(log().at(-1)).toMatchObject({ source: 'admin', delta: 1, amount: 0 });
  });

  test('правка дня: 0 оплат при рублях > 0 и мусор в amount — bad_request', () => {
    const { prov, edit } = setup();
    for (const extra of [{ count: 0, amount: 1 }, { count: 1, amount: -1 }, { count: 1, amount: 1.5 }, { count: 1, amount: '5' }, { count: 1, amount: 100_000_000_001 }, { count: 1, amount: null }]) {
      expect(edit(extra), JSON.stringify(extra)).toEqual(bad);
    }
    expect(prov()).toEqual([]);
  });

  test('0 оплат без суммы, когда у дня есть рубли, — отказ; с суммой 0 — можно', () => {
    const { prov, pay, edit } = setup();
    pay(100_000);
    expect(edit({ count: 0 })).toEqual(bad);
    expect(edit({ count: 0, amount: 0 }).ok).toBe(true);
    expect(prov()).toEqual([[DAY, 'СР1', '0', '0']]);
  });
});

describe('старые листы и приватность', () => {
  test('старые листы без колонки суммы: читаются как 0, запись дописывает колонку', () => {
    const { b, prov, pay, undo } = setup();
    pay();
    const p = b.sheet('Provisional');
    const l = b.sheet('PaymentLog');
    p.rows = p.rows.map((r) => r.slice(0, 3));
    l.rows = l.rows.map((r) => r.slice(0, 7));
    expect(pay(500)).toMatchObject({ ok: true, count: 2, kop: 500 });
    expect(p.rows[0][3]).toBe('amount');
    expect(l.rows[0][7]).toBe('amount');
    expect(prov()).toEqual([[DAY, 'СР1', '2', '500']]);
    expect(undo()).toMatchObject({ ok: true, count: 1, kop: 0 });
    expect(undo()).toMatchObject({ ok: true, count: 0, kop: 0 });
  });

  test('журнал с суммой виден только админу', () => {
    const { b, pay } = setup();
    pay(100_000);
    const raw = JSON.stringify(b.get());
    expect(raw).not.toContain('paymentLog');
    expect(raw).not.toContain('"ref"');
  });
});
