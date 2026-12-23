import { describe, test, expect } from 'vitest';
import { loadBackend, TEST_ADMIN_PIN as PIN, TEST_SCREEN_KEY as KEY } from './gas-harness.mjs';
import { toyOfDayItem } from '../../src/engine/toyOfDay';

// «Сегодня» — 2026-12-10, 10:00 по Москве; все ФИО вымышленные.
const DAY = '2026-12-10';
const MIN = 60_000;
const admin = (b, action, extra = {}) => b.post({ action, pin: PIN, ...extra });
const bad = { ok: false, error: 'bad_request' };
let n = 0;
const ref = () => `r${++n}`;

function setup() {
  const b = loadBackend({ startAt: Date.parse(`${DAY}T10:00:00+03:00`) });
  admin(b, 'setStaff', { staff: [{ name: 'Иванов Иван', group: 'СР1' }, { name: 'Сидорова Анна', group: 'СР5' }] });
  const { groupPins } = admin(b, 'setGroupPins');
  const id = Object.fromEntries(b.get().staff.map((e) => [e.name, e.id]));
  const rg = (group, action, extra = {}) => b.post({ action, group, groupPin: groupPins[group], ...extra });
  return { b, id, rg, groupPins };
}
const toy = (extra = {}) => ({ shop: 'tree', item: 1, slot: 5, employeeId: null, ref: ref(), ...extra });

describe('ключ экрана', () => {
  test('без ключа и с чужим ключом снимка нет', () => {
    const { b } = setup();
    expect(b.get({ k: '' })).toEqual({ ok: false, error: 'key' });
    expect(b.get({ k: 'чужой' })).toEqual({ ok: false, error: 'key' });
    expect(b.get({ k: 'чужой', since: '1' })).toEqual({ ok: false, error: 'key' });
    expect(b.get({ k: KEY }).ok).toBe(true);
  });

  test('ключа ещё нет: снимок закрыт, вход админа создаёт ключ', () => {
    const b = loadBackend({ screenKey: null });
    expect(b.get({ k: '' })).toEqual({ ok: false, error: 'key' });
    const { screenKey } = b.post({ action: 'login', pin: PIN });
    expect(screenKey).toMatch(/^[0-9a-z]{16}$/);
    expect(b.get({ k: screenKey }).ok).toBe(true);
    expect(b.post({ action: 'login', pin: PIN }).screenKey).toBe(screenKey);
  });

  test('РГ получает ключ после верного PIN, при неверном — нет', () => {
    const { b, rg } = setup();
    expect(rg('СР1', 'groupLogin')).toEqual({ ok: true, group: 'СР1', screenKey: KEY });
    expect(b.post({ action: 'groupLogin', group: 'СР1', groupPin: '000000' })).toEqual({ ok: false, error: 'invalid_pin' });
  });

  test('новый ключ: старый перестаёт работать', () => {
    const { b } = setup();
    const { screenKey } = admin(b, 'setScreenKey');
    expect(b.get({ k: KEY }).error).toBe('key');
    expect(b.get({ k: screenKey }).ok).toBe(true);
  });

  test('ключа нет в снимке', () => {
    const { b } = setup();
    expect(JSON.stringify(b.get())).not.toContain(KEY);
  });
});

describe('платёжки РГ', () => {
  const count = (b, g = 'СР1') => b.get().provisional.filter((p) => p.group === g).map((p) => p.count);

  test('+1 и −1 меняют число за сегодня', () => {
    const { b, rg } = setup();
    expect(rg('СР1', 'addPayment', { delta: 1, ref: ref() })).toMatchObject({ ok: true, count: 1 });
    expect(rg('СР1', 'addPayment', { delta: 1, ref: ref() })).toMatchObject({ ok: true, count: 2 });
    expect(rg('СР1', 'addPayment', { delta: -1, ref: ref() })).toMatchObject({ ok: true, count: 1 });
    expect(b.get().provisional).toEqual([{ date: DAY, group: 'СР1', count: 1 }]);
  });

  test('повтор ref ничего не добавляет и версию не двигает', () => {
    const { b, rg } = setup();
    const r = ref();
    rg('СР1', 'addPayment', { delta: 1, ref: r });
    const v = b.get().version;
    expect(rg('СР1', 'addPayment', { delta: 1, ref: r })).toMatchObject({ ok: true, duplicate: true, count: 1, version: v });
    expect([count(b), b.get().version]).toEqual([[1], v]);
  });

  test('ниже нуля и выше 15 нельзя', () => {
    const { b, rg } = setup();
    expect(rg('СР1', 'addPayment', { delta: -1, ref: ref() })).toEqual(bad);
    for (let i = 0; i < 15; i++) rg('СР1', 'addPayment', { delta: 1, ref: ref() });
    expect(rg('СР1', 'addPayment', { delta: 1, ref: ref() })).toEqual(bad);
    expect(count(b)).toEqual([15]);
  });

  test('не больше 40 внесений группы в день', () => {
    const { rg } = setup();
    for (let i = 0; i < 20; i++) {
      rg('СР1', 'addPayment', { delta: 1, ref: ref() });
      rg('СР1', 'addPayment', { delta: -1, ref: ref() });
    }
    expect(rg('СР1', 'addPayment', { delta: 1, ref: ref() })).toEqual(bad);
    expect(rg('СР5', 'addPayment', { delta: 1, ref: ref() }).ok).toBe(true);
  });

  test.each([[{ delta: 2 }], [{ delta: 0 }], [{ delta: '1' }], [{ delta: true }], [{ delta: 1, ref: '' }], [{ delta: 1, ref: 5 }], [{ delta: 1, ref: 'x'.repeat(65) }]])('мусор %j', (extra) => {
    const { rg } = setup();
    expect(rg('СР1', 'addPayment', { ref: ref(), ...extra })).toEqual(bad);
  });

  test('чужую группу не внести', () => {
    const { b, groupPins } = setup();
    expect(b.post({ action: 'addPayment', group: 'СР2', groupPin: groupPins['СР1'], delta: 1, ref: ref() }).error).toBe('invalid_pin');
  });

  test('админ правит то же число, разница — в журнал; журнал виден только админу', () => {
    const { b, rg } = setup();
    for (let i = 0; i < 5; i++) rg('СР1', 'addPayment', { delta: 1, ref: ref() });
    admin(b, 'setProvisional', { date: DAY, group: 'СР1', count: 3 });
    expect(count(b)).toEqual([3]);
    const log = admin(b, 'getPrivate').paymentLog;
    expect(log).toHaveLength(6);
    expect(log.at(-1)).toMatchObject({ date: DAY, group: 'СР1', delta: -2, source: 'admin', at: `${DAY}T10:00:00+03:00` });
    expect(log[0]).toMatchObject({ source: 'rg', delta: 1 });
    expect(JSON.stringify(b.get())).not.toContain('paymentLog');
  });

  test('админ записал то же число — в журнал ничего', () => {
    const { b } = setup();
    admin(b, 'setProvisional', { date: DAY, group: 'СР1', count: 2 });
    admin(b, 'setProvisional', { date: DAY, group: 'СР1', count: 2 });
    expect(admin(b, 'getPrivate').paymentLog).toHaveLength(1);
  });

  test('после импорта за сегодняшний день внести нельзя', () => {
    const { b, rg } = setup();
    b.advance(24 * 60 * MIN);
    admin(b, 'importPayments', { from: DAY, to: DAY, rows: [] });
    admin(b, 'setProvisional', { date: DAY, group: 'СР1', count: 2 });
    b.advance(-24 * 60 * MIN); // часы экрана не важны: сервер сверяет со своей датой
    expect(rg('СР1', 'addPayment', { delta: 1, ref: ref() })).toEqual(bad);
  });
});

describe('последняя платёжка (для Гринча)', () => {
  test('любая новая платёжка прогоняет Гринча, и после «Убрать последнюю» (07.12: платёжка СР5 не вернула игрушки); −1 — нет', () => {
    const { b, rg } = setup();
    expect(b.get().lastPaymentAt).toBeNull();
    rg('СР1', 'addPayment', { delta: 1, ref: ref() });
    expect(b.get().lastPaymentAt).toBe(`${DAY}T10:00:00+03:00`);
    b.advance(30 * MIN);
    rg('СР1', 'addPayment', { delta: -1, ref: ref() });
    expect(b.get().lastPaymentAt).toBe(`${DAY}T10:00:00+03:00`);
    rg('СР5', 'addPayment', { delta: 1, ref: ref() });
    expect(b.get().lastPaymentAt).toBe(`${DAY}T10:30:00+03:00`);
  });

  test('координатор поправил число вниз — следующая платёжка всё равно прогоняет', () => {
    const { b, rg } = setup();
    admin(b, 'setProvisional', { date: DAY, group: 'СР1', count: 3 });
    b.advance(30 * MIN);
    admin(b, 'setProvisional', { date: DAY, group: 'СР1', count: 1 });
    expect(b.get().lastPaymentAt).toBe(`${DAY}T10:00:00+03:00`);
    b.advance(30 * MIN);
    rg('СР5', 'addPayment', { delta: 1, ref: ref() });
    expect(b.get().lastPaymentAt).toBe(`${DAY}T11:00:00+03:00`);
  });

  test('внесение админа тоже считается, правка прошлого дня — нет', () => {
    const { b } = setup();
    admin(b, 'setProvisional', { date: '2026-12-09', group: 'СР1', count: 4 });
    expect(b.get().lastPaymentAt).toBeNull();
    admin(b, 'setProvisional', { date: DAY, group: 'СР1', count: 1 });
    expect(b.get().lastPaymentAt).toBe(`${DAY}T10:00:00+03:00`);
  });

  test('утренний импорт не трогает; на следующий день — как обычно', () => {
    const { b, rg } = setup();
    for (let i = 0; i < 3; i++) rg('СР1', 'addPayment', { delta: 1, ref: ref() });
    const before = b.get().lastPaymentAt;
    b.advance(24 * 60 * MIN);
    admin(b, 'importPayments', { from: DAY, to: DAY, rows: [{ date: DAY, group: 'СР1', author: 'Иванов Иван', invoice: 'A-1' }] });
    expect([b.get().lastPaymentAt, b.get().provisional]).toEqual([before, []]);
    rg('СР1', 'addPayment', { delta: 1, ref: ref() });
    expect(b.get().lastPaymentAt).toBe('2026-12-11T10:00:00+03:00');
  });
});

describe('загрузки оплат (когда загорелась гирлянда недели)', () => {
  test('загрузка, сдвинувшая дату, запоминает время; повтор и более ранний период — нет', () => {
    const { b } = setup();
    expect(b.get().paymentImports).toEqual([]);
    admin(b, 'importPayments', { from: '2026-12-08', to: '2026-12-09', rows: [] });
    expect(b.get().paymentImports).toEqual([{ from: null, through: '2026-12-09', at: `${DAY}T10:00:00+03:00` }]);
    b.advance(60 * MIN);
    admin(b, 'importPayments', { from: '2026-12-08', to: '2026-12-09', rows: [] });
    admin(b, 'importPayments', { from: '2026-12-07', to: '2026-12-07', rows: [] });
    expect(b.get().paymentImports).toHaveLength(1);
    b.advance(24 * 60 * MIN);
    admin(b, 'importPayments', { from: DAY, to: DAY, rows: [] });
    expect(b.get().paymentImports.at(-1)).toEqual({ from: '2026-12-09', through: DAY, at: '2026-12-11T11:00:00+03:00' });
  });

  test('пробная загрузка (dryRun) историю не пишет', () => {
    const { b } = setup();
    admin(b, 'importPayments', { from: '2026-12-09', to: '2026-12-09', rows: [], dryRun: true });
    expect(b.get().paymentImports).toEqual([]);
  });
});

describe('покупки', () => {
  test('игрушка с местом и именем', () => {
    const { b, id, rg } = setup();
    const r = rg('СР1', 'buy', toy({ employeeId: id['Иванов Иван'] }));
    expect(r).toMatchObject({ ok: true, id: 1 });
    expect(b.get().purchases).toEqual([
      { id: 1, at: `${DAY}T10:00:00+03:00`, date: DAY, group: 'СР1', shop: 'tree', item: 1, slot: 5, employeeId: id['Иванов Иван'], cancelledAt: null, note: null, color: null },
    ]);
  });

  test.each([
    ['gift', 102], ['attic', 201], ['attic', 213], ['cellar', 301], ['cellar', 313],
  ])('%s %i без места', (shop, item) => {
    const { b, rg } = setup();
    expect(rg('СР5', 'buy', toy({ shop, item, slot: null })).ok).toBe(true);
    expect(b.get().purchases[0]).toMatchObject({ shop, item, slot: null, employeeId: null });
  });

  test.each([
    [{ item: 0 }], [{ item: 31 }], [{ item: 1.5 }], [{ item: '1' }], [{ item: 101 }], [{ slot: 0 }], [{ slot: 67 }], [{ slot: null }], [{ slot: 1.5 }],
    [{ shop: 'gift', item: 101, slot: 5 }], [{ shop: 'gift', item: 104, slot: null }], [{ shop: 'attic', item: 226, slot: null }],
    [{ shop: 'attic', item: 301, slot: null }], [{ shop: 'cellar', item: 327, slot: null }], [{ shop: 'лавка' }], [{ shop: 'constructor' }],
    [{ employeeId: 'нет такого' }], [{ employeeId: 5 }], [{ ref: '' }], [{ ref: undefined }],
  ])('мусор %j', (extra) => {
    const { b, rg } = setup();
    expect(rg('СР1', 'buy', toy(extra))).toEqual(bad);
    expect(b.get().purchases).toEqual([]);
  });

  test('повтор ref той же группы — та же покупка', () => {
    const { b, rg } = setup();
    const t = toy();
    rg('СР1', 'buy', t);
    const v = b.get().version;
    expect(rg('СР1', 'buy', t)).toMatchObject({ ok: true, id: 1, duplicate: true, version: v });
    expect(b.get().purchases).toHaveLength(1);
  });

  test('тот же ref другой группы — другая покупка', () => {
    const { b, rg } = setup();
    const t = toy();
    rg('СР1', 'buy', t);
    expect(rg('СР5', 'buy', t)).toMatchObject({ ok: true, id: 2 });
    expect(b.get().purchases.map((p) => p.group)).toEqual(['СР1', 'СР5']);
  });

  test('чужой PIN не покупает', () => {
    const { b, groupPins } = setup();
    expect(b.post({ action: 'buy', group: 'СР2', groupPin: groupPins['СР1'], ...toy() }).error).toBe('invalid_pin');
  });

  test('не больше 40 покупок группы в день', () => {
    const { rg } = setup();
    for (let i = 0; i < 40; i++) expect(rg('СР1', 'buy', toy()).ok).toBe(true);
    expect(rg('СР1', 'buy', toy())).toEqual(bad);
    expect(rg('СР5', 'buy', toy()).ok).toBe(true);
  });

  test('отмена: вещь помечена, номер не переиспользуется, причина только у админа', () => {
    const { b, rg } = setup();
    rg('СР1', 'buy', toy());
    b.advance(5 * MIN);
    expect(admin(b, 'cancelPurchase', { id: 1, reason: 'ошиблись местом' })).toMatchObject({ ok: true });
    expect(b.get().purchases[0].cancelledAt).toBe(`${DAY}T10:05:00+03:00`);
    expect(JSON.stringify(b.get())).not.toContain('ошиблись');
    expect(admin(b, 'getPrivate').cancelReasons).toEqual({ 1: 'ошиблись местом' });
    expect(rg('СР1', 'buy', toy()).id).toBe(2);
  });

  test.each([[{ id: 1, reason: '' }], [{ id: 1, reason: '  ' }], [{ id: 1, reason: 'x'.repeat(201) }], [{ id: 1, reason: '=1+1' }], [{ id: 9, reason: 'нет такой' }], [{ id: '1', reason: 'да' }]])('отмена: мусор %j', (extra) => {
    const { b, rg } = setup();
    rg('СР1', 'buy', toy());
    expect(admin(b, 'cancelPurchase', extra)).toEqual(bad);
    expect(b.get().purchases[0].cancelledAt).toBeNull();
  });

  test('дважды не отменить', () => {
    const { b, rg } = setup();
    rg('СР1', 'buy', toy());
    admin(b, 'cancelPurchase', { id: 1, reason: 'раз' });
    expect(admin(b, 'cancelPurchase', { id: 1, reason: 'два' })).toEqual(bad);
  });
});

describe('выдача валюты', () => {
  test('запись видна без причины', () => {
    const { b } = setup();
    expect(admin(b, 'grant', { group: 'СР2', kind: 'flakes', delta: -5, reason: 'ошибка выгрузки', ref: ref() })).toMatchObject({ ok: true, id: 1 });
    expect(b.get().grants).toEqual([{ id: 1, date: DAY, group: 'СР2', kind: 'flakes', delta: -5 }]);
    expect(admin(b, 'getPrivate').grantReasons).toEqual({ 1: 'ошибка выгрузки' });
  });

  test('повтор ref не выдаёт второй раз', () => {
    const { b } = setup();
    const g = { group: 'СР2', kind: 'coins', delta: 3, reason: 'ручная', ref: ref() };
    admin(b, 'grant', g);
    expect(admin(b, 'grant', g)).toMatchObject({ ok: true, duplicate: true });
    expect(b.get().grants).toHaveLength(1);
  });

  test.each([[{ delta: 0 }], [{ delta: 501 }], [{ delta: -501 }], [{ delta: 1.5 }], [{ kind: 'рубли' }], [{ group: 'СР4' }], [{ reason: '' }], [{ reason: '=A1' }], [{ ref: '' }]])('мусор %j', (extra) => {
    const { b } = setup();
    expect(admin(b, 'grant', { group: 'СР2', kind: 'coins', delta: 3, reason: 'ручная', ref: ref(), ...extra })).toEqual(bad);
  });
});

describe('Гринч', () => {
  test('по умолчанию сам по себе, 120 минут, команд нет', () => {
    expect(setup().b.get().grinch).toEqual({ auto: true, quietMin: 120, commands: [] });
  });

  test('настройки и команды', () => {
    const { b } = setup();
    expect(admin(b, 'setGrinch', { auto: false, quietMin: 90 }).ok).toBe(true);
    admin(b, 'grinchCommand', { kind: 'steal' });
    b.advance(MIN);
    admin(b, 'grinchCommand', { kind: 'return' });
    expect(b.get().grinch).toEqual({
      auto: false, quietMin: 90,
      commands: [{ id: 1, kind: 'steal', at: `${DAY}T10:00:00+03:00` }, { id: 2, kind: 'return', at: `${DAY}T10:01:00+03:00` }],
    });
  });

  test('хранит 20 последних команд, номера растут', () => {
    const { b } = setup();
    for (let i = 0; i < 25; i++) admin(b, 'grinchCommand', { kind: 'garland' });
    const ids = b.get().grinch.commands.map((c) => c.id);
    expect([ids.length, ids[0], ids.at(-1)]).toEqual([20, 6, 25]);
  });

  test.each([['setGrinch', { auto: 1, quietMin: 120 }], ['setGrinch', { auto: true, quietMin: 29 }], ['setGrinch', { auto: true, quietMin: 481 }], ['setGrinch', { auto: true }], ['grinchCommand', { kind: 'взорвать' }]])('%s: мусор %j', (action, extra) => {
    expect(admin(setup().b, action, extra)).toEqual(bad);
  });

  test('РГ Гринчем не управляет', () => {
    const { b, groupPins } = setup();
    expect(b.post({ action: 'grinchCommand', pin: groupPins['СР3'], kind: 'steal' }).ok).toBe(false);
  });
});

describe('команды экрану', () => {
  test('очередь из 10 последних, свежее 10 минут', () => {
    const { b } = setup();
    for (let i = 0; i < 12; i++) admin(b, 'screenCommand', { kind: 'salute' });
    expect(b.get().commands.map((c) => c.id)).toEqual([3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    b.advance(11 * MIN);
    expect(b.get().commands).toEqual([]);
    admin(b, 'screenCommand', { kind: 'snowball', group: 'СР3' });
    expect(b.get().commands).toEqual([{ id: 13, at: `${DAY}T10:11:00+03:00`, kind: 'snowball', group: 'СР3' }]);
  });

  test('команда двигает версию: экран узнаёт на ближайшем опросе', () => {
    const { b } = setup();
    const v = b.get().version;
    expect(admin(b, 'screenCommand', { kind: 'replay' }).version).toBe(v + 1);
  });

  test.each([[{ kind: 'взрыв' }], [{ kind: 'snowball' }], [{ kind: 'snowball', group: 'СР4' }]])('мусор %j', (extra) => {
    expect(admin(setup().b, 'screenCommand', extra)).toEqual(bad);
  });
});

describe('пульт часового показа (03.12)', () => {
  const DEF = { on: true, rooms: true, shop: true, tour: true, from: 10, to: 18, roomSec: 58, shopSec: 58 };

  test('по умолчанию — как было: включён, все части, 10–18, 58 секунд', () => {
    expect(setup().b.get().show).toEqual(DEF);
  });

  test('setShow сохраняет настройки и двигает версию', () => {
    const { b } = setup();
    const v = b.get().version;
    const show = { ...DEF, tour: false, from: 11, to: 17, roomSec: 30, shopSec: 20 };
    const r = admin(b, 'setShow', { show });
    expect(r).toMatchObject({ ok: true, version: v + 1, show });
    expect(b.get().show).toEqual(show);
  });

  test('без админ-PIN не меняется', () => {
    const { b, groupPins } = setup();
    expect(b.post({ action: 'setShow', group: 'СР1', groupPin: groupPins['СР1'], show: DEF }).ok).toBe(false);
    expect(b.get().show).toEqual(DEF);
  });

  test.each([
    [{ ...DEF, from: 18, to: 18 }], [{ ...DEF, from: -1 }], [{ ...DEF, to: 25 }], [{ ...DEF, from: 10.5 }],
    [{ ...DEF, roomSec: 9 }], [{ ...DEF, roomSec: 121 }], [{ ...DEF, shopSec: '30' }], [{ ...DEF, on: 'да' }],
    [{ on: true }], [null], ['show'],
  ])('мусор %j', (show) => {
    const { b } = setup();
    expect(admin(b, 'setShow', { show })).toEqual(bad);
    expect(b.get().show).toEqual(DEF);
  });

  test('кнопки показа — команды экрану', () => {
    const { b } = setup();
    for (const kind of ['showAll', 'showRooms', 'showTour']) expect(admin(b, 'screenCommand', { kind }).ok).toBe(true);
    expect(b.get().commands.map((c) => c.kind)).toEqual(['showAll', 'showRooms', 'showTour']);
  });
});

describe('финал', () => {
  const imported = () => {
    const s = setup();
    admin(s.b, 'importPayments', { from: '2026-12-01', to: '2026-12-09', rows: [] });
    return s;
  };

  test('дата не позже последнего официального импорта', () => {
    const { b } = imported();
    expect(admin(b, 'setFinale', { cutoff: '2026-12-10' })).toEqual(bad);
    expect(admin(b, 'setFinale', { cutoff: '2026-11-30' })).toEqual(bad);
    expect(admin(b, 'setFinale', { cutoff: '2026-12-09' }).ok).toBe(true);
    expect(b.get().finale).toEqual({ cutoff: '2026-12-09', at: `${DAY}T10:00:00+03:00` });
  });

  test('без импорта финала нет', () => {
    expect(admin(setup().b, 'setFinale', { cutoff: '2026-12-09' })).toEqual(bad);
  });

  test('после финала лавка закрыта, отмена финала открывает', () => {
    const { b, rg } = imported();
    admin(b, 'setFinale', { cutoff: '2026-12-09' });
    expect(rg('СР1', 'buy', toy())).toEqual({ ok: false, error: 'finished' });
    expect(rg('СР1', 'addPayment', { delta: 1, ref: ref() })).toEqual({ ok: false, error: 'finished' });
    expect(admin(b, 'clearFinale').ok).toBe(true);
    expect([b.get().finale, rg('СР1', 'buy', toy()).ok]).toEqual([null, true]);
  });

  test('повтор покупки, прошедшей до финала, отвечает успехом', () => {
    const { b, rg } = imported();
    const t = toy();
    rg('СР1', 'buy', t);
    admin(b, 'setFinale', { cutoff: '2026-12-09' });
    expect(rg('СР1', 'buy', t)).toMatchObject({ ok: true, id: 1, duplicate: true });
  });

  test('отменять нечего', () => {
    expect(admin(setup().b, 'clearFinale')).toEqual(bad);
  });
});

test('старых действий питомцев нет', () => {
  const { b, rg } = setup();
  for (const a of ['useItem', 'vacation', 'setOverride']) expect(rg('СР1', a, { ref: ref() }).error).toBe('bad_request');
  expect(b.get()).not.toHaveProperty('overrides');
});

describe('волна 2б: цвет вещи комнаты', () => {
  const room = (extra = {}) => ({ shop: 'attic', item: 214, slot: null, employeeId: null, ref: ref(), ...extra });

  test('buy attic with color 3 stores 3; cellar without color stores 0', () => {
    const { b, rg } = setup();
    expect(rg('СР1', 'buy', room({ color: 3 })).ok).toBe(true);
    expect(rg('СР1', 'buy', room({ shop: 'cellar', item: 326 })).ok).toBe(true);
    expect(b.get().purchases.map((p) => [p.item, p.color])).toEqual([[214, 3], [326, 0]]);
  });

  test.each([[5], [-1], ['1'], [1.5], [true]])('color %j → bad_request', (color) => {
    const { rg } = setup();
    expect(rg('СР1', 'buy', room({ color }))).toEqual(bad);
  });

  test('tree or gift with color → bad_request; null — как без цвета', () => {
    const { b, rg } = setup();
    expect(rg('СР1', 'buy', toy({ color: 1 }))).toEqual(bad);
    expect(rg('СР1', 'buy', toy({ shop: 'gift', item: 101, slot: null, color: 0 }))).toEqual(bad);
    expect(rg('СР1', 'buy', toy({ color: null })).ok).toBe(true);
    expect(b.get().purchases[0].color).toBeNull();
  });

  test('codes 225 and 326 accepted, 226 and 327 rejected', () => {
    const { rg } = setup();
    expect(rg('СР1', 'buy', room({ item: 225 })).ok).toBe(true);
    expect(rg('СР1', 'buy', room({ shop: 'cellar', item: 326 })).ok).toBe(true);
    expect(rg('СР1', 'buy', room({ item: 226 }))).toEqual(bad);
    expect(rg('СР1', 'buy', room({ shop: 'cellar', item: 327 }))).toEqual(bad);
  });

  test('old pages without color still buy old codes', () => {
    const { b, rg } = setup();
    expect(rg('СР5', 'buy', { shop: 'cellar', item: 309, slot: null, ref: ref() }).ok).toBe(true);
    expect(b.get().purchases[0]).toMatchObject({ item: 309, color: 0 });
  });
});

describe('волна 2а: серии, редкая, игрушка дня, записки', () => {
  // 10.12 — десятый день игры: по кругу коллекции (9 mod 8 = 1) это 502
  const TODAY_TOY = 502;
  const H = 60 * MIN;

  test('покупка дописывается в таблицу до снятия блокировки: следующий запрос видит её (первый покупатель игрушки дня)', () => {
    const { b, rg } = setup();
    expect(rg('СР1', 'buy', toy({ item: 1, slot: 3 })).ok).toBe(true);
    const log = b.lockLog();
    expect(log.at(-1)).toBe('release');
    expect(log.at(-2)).toBe('flush');
  });

  test('чужая серия — отказ, своя — можно', () => {
    const { rg } = setup();
    expect(rg('СР1', 'buy', toy({ item: 421, slot: 3 }))).toEqual(bad);
    expect(rg('СР1', 'buy', toy({ item: 411, slot: 3 })).ok).toBe(true);
    expect(rg('СР1', 'buy', toy({ item: 417, slot: 3 }))).toEqual(bad);
    expect(rg('СР1', 'buy', toy({ item: 441, slot: 3 }))).toEqual(bad);
  });

  test('редкая — одна на группу; после отмены — снова можно', () => {
    const { b, rg } = setup();
    expect(rg('СР1', 'buy', toy({ item: 416, slot: 60 })).ok).toBe(true);
    expect(rg('СР1', 'buy', toy({ item: 416, slot: 61 }))).toEqual({ ok: false, error: 'owned' });
    expect(rg('СР5', 'buy', toy({ item: 456, slot: 61 })).ok).toBe(true);
    admin(b, 'cancelPurchase', { id: 1, reason: 'проверка' });
    expect(rg('СР1', 'buy', toy({ item: 416, slot: 62 })).ok).toBe(true);
  });

  test('игрушка дня: купила первая группа, вторая получает taken', () => {
    const { b, rg } = setup();
    expect(rg('СР2', 'buy', toy({ item: TODAY_TOY, slot: 40 })).ok).toBe(true);
    expect(rg('СР5', 'buy', toy({ item: TODAY_TOY, slot: 41 }))).toEqual({ ok: false, error: 'taken' });
    expect(b.get().purchases.filter((p) => p.item === TODAY_TOY)).toHaveLength(1);
  });

  test('после 18:00 и в выходной — ушла', () => {
    const { b, rg } = setup();
    b.advance(8 * H);
    expect(rg('СР2', 'buy', toy({ item: TODAY_TOY, slot: 40 }))).toEqual({ ok: false, error: 'gone' });
    const w = setup();
    admin(w.b, 'setNonWorking', { nonWorking: [DAY] });
    expect(w.rg('СР2', 'buy', toy({ item: TODAY_TOY, slot: 40 }))).toEqual({ ok: false, error: 'gone' });
  });

  test('не сегодняшняя игрушка — changed; после замены покупается новая', () => {
    const { b, rg } = setup();
    expect(rg('СР2', 'buy', toy({ item: 503, slot: 40 }))).toEqual({ ok: false, error: 'changed' });
    expect(admin(b, 'setToyOfDay', { date: DAY, item: 506 }).ok).toBe(true);
    expect(rg('СР2', 'buy', toy({ item: TODAY_TOY, slot: 40 }))).toEqual({ ok: false, error: 'changed' });
    expect(rg('СР2', 'buy', toy({ item: 506, slot: 40 })).ok).toBe(true);
  });

  test('замена: сегодня или завтра, рабочий день, из коллекции, пока не купили; видна в снимке', () => {
    const { b, rg } = setup();
    admin(b, 'setNonWorking', { nonWorking: ['2026-12-12'] });
    expect(admin(b, 'setToyOfDay', { date: '2026-12-09', item: 506 })).toEqual(bad);
    expect(admin(b, 'setToyOfDay', { date: '2026-12-12', item: 506 })).toEqual(bad);
    expect(admin(b, 'setToyOfDay', { date: '2026-12-12', item: 506 })).toEqual(bad);
    expect(admin(b, 'setToyOfDay', { date: DAY, item: 499 })).toEqual(bad);
    expect(admin(b, 'setToyOfDay', { date: '2026-12-11', item: 507 }).ok).toBe(true);
    expect(b.get().toyOfDay).toEqual({ '2026-12-11': 507 });
    expect(rg('СР2', 'buy', toy({ item: TODAY_TOY, slot: 40 })).ok).toBe(true);
    expect(admin(b, 'setToyOfDay', { date: DAY, item: 506 })).toEqual({ ok: false, error: 'taken' });
    expect(rg('СР1', 'groupLogin').ok).toBe(true);
    expect(rg('СР1', 'setToyOfDay', { date: DAY, item: 506 }).ok).toBe(false);
  });

  test('записка: только с сотрудником, без пробелов по краям, до 60 знаков', () => {
    const { b, id, rg } = setup();
    const who = id['Иванов Иван'];
    expect(rg('СР1', 'buy', toy({ employeeId: who, note: '  За лучший декабрь!  ' })).ok).toBe(true);
    expect(b.get().purchases[0].note).toBe('За лучший декабрь!');
    expect(rg('СР1', 'buy', toy({ slot: 6, note: 'без сотрудника' }))).toEqual(bad);
    expect(rg('СР1', 'buy', toy({ slot: 6, employeeId: who, note: 'я'.repeat(61) }))).toEqual(bad);
    expect(rg('СР1', 'buy', toy({ slot: 6, employeeId: who, note: 5 }))).toEqual(bad);
    expect(rg('СР1', 'buy', toy({ slot: 6, employeeId: who, note: '   ' })).ok).toBe(true);
    // записка не становится формулой в таблице: как причина отмены, не начинается с = + - @
    for (const note of ['=HYPERLINK("x")', '+1 к карме', '-5', '@all', '  =1+1']) expect(rg('СР1', 'buy', toy({ slot: 7, employeeId: who, note }))).toEqual(bad);
    expect(b.get().purchases[1].note).toBeNull();
  });

  test('паритет: сервер выбирает игрушку дня так же, как игра', () => {
    const { b } = setup();
    for (let d = 1; d <= 30; d++) {
      const date = `2026-12-${String(d).padStart(2, '0')}`;
      expect(b.run('toyOfDay_', date, {})).toBe(toyOfDayItem(date, {}));
    }
    expect(b.run('toyOfDay_', '2026-12-04', { '2026-12-04': 506 })).toBe(506);
  });
});

describe('фраза финала (сервер v8)', () => {
  test('админ сохраняет фразу: в снимке без пробелов по краям, версия двигается; пусто — поле пустое', () => {
    const { b } = setup();
    expect(b.get().finaleText).toBeNull();
    const v0 = b.get().version;
    expect(admin(b, 'setFinaleText', { text: '  Спасибо за год!\nДо встречи!  ' }).ok).toBe(true);
    expect(b.get().finaleText).toBe('Спасибо за год!\nДо встречи!');
    expect(b.get().version).toBeGreaterThan(v0);
    expect(admin(b, 'setFinaleText', { text: '   ' }).ok).toBe(true);
    expect(b.get().finaleText).toBeNull();
  });

  test('длиннее 220 знаков, не строка, без PIN админа и с PIN группы — нельзя', () => {
    const { b, rg } = setup();
    expect(admin(b, 'setFinaleText', { text: 'я'.repeat(220) }).ok).toBe(true);
    expect(admin(b, 'setFinaleText', { text: 'я'.repeat(221) })).toEqual(bad);
    expect(admin(b, 'setFinaleText', { text: 42 })).toEqual(bad);
    expect(b.post({ action: 'setFinaleText', text: 'Ура' }).ok).toBe(false);
    expect(rg('СР1', 'setFinaleText', { text: 'Ура' }).ok).toBe(false);
    expect(b.get().finaleText).toBe('я'.repeat(220));
  });

  test('фраза видна и экрану по ключу', () => {
    const { b } = setup();
    admin(b, 'setFinaleText', { text: 'С Новым годом!' });
    expect(b.get({ k: KEY }).finaleText).toBe('С Новым годом!');
  });
});

describe('образы людей финала (сервер v8, спека 14.11)', () => {
  test('админ выбирает образ каждого из троих: в снимке, версия двигается', () => {
    const { b } = setup();
    expect(b.get().finaleLook).toBeNull();
    const v0 = b.get().version;
    expect(admin(b, 'setFinaleLook', { look: { organizer: 2, sales: 1, product: 2 } }).ok).toBe(true);
    expect(b.get().finaleLook).toEqual({ organizer: 2, sales: 1, product: 2 });
    expect(b.get().version).toBeGreaterThan(v0);
    expect(b.get({ k: KEY }).finaleLook).toEqual({ organizer: 2, sales: 1, product: 2 });
  });

  test('только 1 или 2 для трёх ролей; не объект, чужая роль, нет роли, без PIN админа — нельзя', () => {
    const { b, rg } = setup();
    expect(admin(b, 'setFinaleLook', { look: { organizer: 1, sales: 2, product: 1 } }).ok).toBe(true);
    for (const look of [{ organizer: 3, sales: 1, product: 1 }, { organizer: 1, sales: 1 }, { organizer: 1, sales: 1, product: 1, lead: 2 }, { organizer: '2', sales: 1, product: 1 }, 'organizer', [1, 2, 1], null]) {
      expect(admin(b, 'setFinaleLook', { look })).toEqual(bad);
    }
    expect(b.post({ action: 'setFinaleLook', look: { organizer: 2, sales: 2, product: 2 } }).ok).toBe(false);
    expect(rg('СР1', 'setFinaleLook', { look: { organizer: 2, sales: 2, product: 2 } }).ok).toBe(false);
    expect(b.get().finaleLook).toEqual({ organizer: 1, sales: 2, product: 1 });
  });
});

describe('поздравление генерального директора (сервер v9, спека 16)', () => {
  test('админ сохраняет фразу и наряд вместе: в снимке без пробелов по краям, версия двигается, экран видит', () => {
    const { b } = setup();
    expect(b.get().finaleDirector).toBeNull();
    const v0 = b.get().version;
    expect(admin(b, 'setFinaleDirector', { text: '  Поздравляю!\nВы молодцы!  ', look: 2 }).ok).toBe(true);
    expect(b.get().finaleDirector).toEqual({ text: 'Поздравляю!\nВы молодцы!', look: 2 });
    expect(b.get().version).toBeGreaterThan(v0);
    expect(b.get({ k: KEY }).finaleDirector).toEqual({ text: 'Поздравляю!\nВы молодцы!', look: 2 });
  });

  test('пустая фраза — сохраняется пустой (экран берёт свою), наряд остаётся', () => {
    const { b } = setup();
    expect(admin(b, 'setFinaleDirector', { text: '   ', look: 2 }).ok).toBe(true);
    expect(b.get().finaleDirector).toEqual({ text: '', look: 2 });
  });

  test('длиннее 160 знаков, не строка, наряд не 1 и не 2, без PIN админа и с PIN группы — нельзя', () => {
    const { b, rg } = setup();
    expect(admin(b, 'setFinaleDirector', { text: 'я'.repeat(160), look: 1 }).ok).toBe(true);
    expect(admin(b, 'setFinaleDirector', { text: 'я'.repeat(161), look: 1 })).toEqual(bad);
    for (const body of [{ text: 42, look: 1 }, { look: 1 }, { text: 'Ура' }, { text: 'Ура', look: 3 }, { text: 'Ура', look: '2' }, { text: 'Ура', look: null }]) {
      expect(admin(b, 'setFinaleDirector', body)).toEqual(bad);
    }
    expect(b.post({ action: 'setFinaleDirector', text: 'Ура', look: 2 }).ok).toBe(false);
    expect(rg('СР1', 'setFinaleDirector', { text: 'Ура', look: 2 }).ok).toBe(false);
    expect(b.get().finaleDirector).toEqual({ text: 'я'.repeat(160), look: 1 });
  });

  test('фраза финала и образы троих живут отдельно', () => {
    const { b } = setup();
    admin(b, 'setFinaleText', { text: 'С Новым годом!' });
    admin(b, 'setFinaleDirector', { text: 'Ура', look: 2 });
    expect(b.get().finaleText).toBe('С Новым годом!');
    expect(b.get().finaleLook).toBeNull();
  });
});
