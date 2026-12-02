import { describe, expect, test } from 'vitest';
import { ApiError } from '@/data/api';
import { buildFacts } from '@/data/facts';
import { emptySnapshot } from '@/data/testkit';
import { itemByCode } from '@/engine/catalog';
import { buy, person } from '@/engine/testkit';
import { anywhereTarget, askAccepted, buyBody, noteError, buyError, confirmText, dayCard, employeesOf, paymentState, rareCard, roomPlaces, treeCards } from './model';

// СР1: двое с планом 11 → 1 оплата ≈ 4,5 монеты
const staff = [person({ id: 'a', name: 'Иванов Иван', shortName: 'Иванов И.', paymentPlan: 11 }), person({ id: 'b', name: 'Петров Пётр', shortName: 'Петров П.', paymentPlan: 11 })];
const snap = (over = {}) => emptySnapshot(1, { staff, ...over });
const facts = (s = snap()) => buildFacts(s, s.serverNow.slice(0, 10));

describe('лавка', () => {
  test('открыт первый ярус: шесть игрушек и своя серия с ценами, серые — с нехваткой', () => {
    const s = snap({ provisional: [{ date: '2026-12-10', group: 'СР1', count: 1 }] }); // 4 монеты
    const t = treeCards(s, facts(s), 'СР1');
    expect([t.tier, t.free.length]).toEqual([1, 20]);
    expect(t.options.map((o) => [o.item.code, o.state, o.lack])).toEqual([
      [1, 'buy', 0], [2, 'poor', 1], [3, 'poor', 2], [4, 'buy', 0], [5, 'poor', 1], [6, 'poor', 2], [411, 'poor', 1],
    ]);
  });

  test('баланс ниже нуля показан нулём, всё серое', () => {
    const s = snap({ purchases: [buy(1, 'СР1', 3, 1)] });
    const t = treeCards(s, facts(s), 'СР1');
    expect(t.balance).toBe(0);
    expect(t.options.every((o) => o.state === 'poor')).toBe(true);
  });

  test('после финала всё закрыто', () => {
    const s = snap({ provisional: [{ date: '2026-12-10', group: 'СР1', count: 9 }], finale: { cutoff: '2026-12-09', at: 'x' } });
    expect(treeCards(s, facts(s), 'СР1').options.every((o) => o.state === 'closed')).toBe(true);
  });

  test('ёлка полна — игрушек нет, только подарки', () => {
    const all = Array.from({ length: 66 }, (_, i) => buy(i + 1, 'СР2', Math.floor(i / 14) * 6 + 1, i + 1));
    const s = snap({ purchases: all });
    expect(treeCards(s, facts(s), 'СР1')).toMatchObject({ tier: null, options: [] });
  });
});

describe('комната (волна 2б)', () => {
  test('room places in table order with currency', () => {
    const s = snap();
    expect(roomPlaces(s, facts(s), 'СР1').map((p) => [p.place, p.title, p.currency])).toEqual([
      ['wall', 'Стена', 'flakes'], ['window', 'Окно', 'flakes'], ['light', 'Свет', 'flakes'], ['rug', 'Ковёр', 'flakes'], ['smalls', 'Мелочи на подоконнике', 'flakes'],
      ['sofa', 'Диван', 'keys'], ['fireplace', 'Камин', 'keys'], ['corner', 'Угол комнаты', 'keys'], ['table', 'Стол', 'keys'], ['shelves', 'Полки', 'keys'],
    ]);
  });

  test('owned shows item and color; options — вещи места по порядку каталога', () => {
    const s = snap({ purchases: [buy(1, 'СР1', 315, null, { shop: 'cellar', color: 1 })] });
    const sofa = roomPlaces(s, facts(s), 'СР1').find((p) => p.place === 'sofa')!;
    expect([sofa.owned?.item.code, sofa.owned?.color]).toEqual([315, 1]);
    expect(sofa.options.map((o) => o.item.code)).toEqual([314, 315, 316, 317, 310]);
    expect(sofa.options.every((o) => o.state !== 'owned')).toBe(true);
  });
});

describe('платёжки', () => {
  test('счётчик за сегодня и границы', () => {
    expect(paymentState(snap(), 'СР1')).toEqual({ today: 0, canAdd: true, canRemove: false, reason: null });
    expect(paymentState(snap({ provisional: [{ date: '2026-12-10', group: 'СР1', count: 15 }] }), 'СР1')).toMatchObject({ canAdd: false, canRemove: true });
  });

  test('день уже загружен из файла', () => {
    expect(paymentState(snap({ paymentsImportedThrough: '2026-12-10' }), 'СР1')).toMatchObject({ canAdd: false, canRemove: false, reason: 'Этот день уже загружен из файла' });
  });

  test('после финала закрыто', () => {
    expect(paymentState(snap({ finale: { cutoff: '2026-12-09', at: 'x' } }), 'СР1').reason).toBe('Игра окончена, лавка закрыта');
  });
});

describe('сотрудники для именной игрушки', () => {
  test('только свои, на месте и не скрытые', () => {
    const more = [...staff, person({ id: 'c', name: 'Сидоров С', group: 'СР2' }), person({ id: 'd', name: 'Ушедший У', fireDate: '2026-12-05' }), person({ id: 'e', name: 'Скрытый С', hiddenFromRating: true })];
    const s = snap({ staff: more, absences: [{ employeeId: 'b', kind: 'vacation', from: '2026-12-08', to: '2026-12-12' }] });
    expect(employeesOf(s, 'СР1').map((e) => e.id)).toEqual(['a']);
  });
});

describe('тексты', () => {
  test('вопрос перед покупкой', () => {
    expect(confirmText(itemByCode(26)!, { tier: 5 })).toBe('Повесить «Щелкунчик» за 12 монет на 5-й ярус?');
    expect(confirmText(itemByCode(26)!, { tier: 5, employee: 'Иванов И.' })).toBe('Повесить «Щелкунчик» за 12 монет на 5-й ярус? Посвящение: Иванов И.');
    expect(confirmText(itemByCode(203)!, { color: 0, replaces: { item: itemByCode(201)!, color: 2 } })).toBe('Поставить на место «Стена» «Большой бант» (бордовый) за 14 снежинок? Заменит «Еловый венок».');
    expect(confirmText(itemByCode(309)!, { color: 4 })).toBe('Поставить на место «Камин» «Камин с изразцами» (графит) за 28 ключиков?');
    expect(confirmText(itemByCode(101)!, {})).toBe('Положить под ёлку «Маленький подарок» за 5 монет?');
  });

  test('ошибки', () => {
    expect(buyError(new ApiError('finished', 'x'))).toBe('Игра окончена, лавка закрыта');
    expect(buyError(new ApiError('network', 'x'))).toBe('Нет связи. Нажмите ещё раз: повтор не спишет дважды');
    expect(buyError(new ApiError('bad_request', 'x'))).toBe('Данные устарели, страница обновлена. Проверьте и повторите');
    expect(buyError(new ApiError('invalid_pin', 'x'))).toBe('PIN сменился. Войдите заново');
  });

  test('ответ на вопрос раньше 500 мс — второй щелчок двойного нажатия, не ответ', () => {
    expect([askAccepted(1000, 1499), askAccepted(1000, 1500)]).toEqual([false, true]);
  });
});

test('confirm text for room thing with and without replace; та же вещь — перекрасить', () => {
  expect(confirmText(itemByCode(315)!, { color: 1, replaces: { item: itemByCode(314)!, color: 0 } })).toBe('Поставить на место «Диван» «Кресло-качалка» (изумрудный) за 20 ключиков? Заменит «Диван-честерфилд».');
  expect(confirmText(itemByCode(220)!, { color: 0 })).toBe('Поставить на место «Ковёр» «Ковёр с узором» (бордовый) за 18 снежинок?');
  expect(confirmText(itemByCode(315)!, { color: 3, replaces: { item: itemByCode(315)!, color: 1 } })).toBe('Перекрасить «Кресло-качалка» в горчичный за 20 ключиков?');
});

test('buy key carries color: тело запроса по ключу траты', () => {
  const c = { group: 'СР1' as const, groupPin: 'p', employee: '', memo: '' };
  expect(buyBody('attic:214:3', c, 'r1')).toEqual({ action: 'buy', body: { group: 'СР1', groupPin: 'p', shop: 'attic', item: 214, slot: null, color: 3, employeeId: null, ref: 'r1' } });
  expect(buyBody('tree:5:12', { ...c, employee: 'e1', memo: ' Спасибо! ' }, 'r2')).toEqual({ action: 'buy', body: { group: 'СР1', groupPin: 'p', shop: 'tree', item: 5, slot: 12, employeeId: 'e1', note: 'Спасибо!', ref: 'r2' } });
  expect(buyBody('gift:101', c, 'r3').body).toMatchObject({ shop: 'gift', item: 101, slot: null, employeeId: null });
  expect(buyBody('gift:101', c, 'r3').body).not.toHaveProperty('color');
  expect(buyBody('pay:1', c, 'r4')).toEqual({ action: 'addPayment', body: { group: 'СР1', groupPin: 'p', delta: 1, ref: 'r4' } });
});

describe('волна 2а: серия, редкая, игрушка дня', () => {
  const rich = (over = {}) => snap({ provisional: [{ date: '2026-12-10', group: 'СР1', count: 9 }], ...over });

  test('лавка яруса: шесть общих и своя игрушка серии; чужой серии нет', () => {
    const s = rich();
    expect(treeCards(s, facts(s), 'СР1').options.map((o) => o.item.code)).toEqual([1, 2, 3, 4, 5, 6, 411]);
    expect(treeCards(s, facts(s), 'СР5').options.map((o) => o.item.code)).toEqual([1, 2, 3, 4, 5, 6, 451]);
  });

  test('редкая: своя карточка, после покупки — «уже есть»; отменённая не в счёт', () => {
    const s = rich();
    expect(rareCard(s, facts(s), 'СР1')).toMatchObject({ item: { code: 416, name: 'Царская мантия' }, state: 'buy' });
    const bought = rich({ purchases: [buy(1, 'СР1', 416, 60)] });
    expect(rareCard(bought, facts(bought), 'СР1').state).toBe('owned');
    const cancelled = rich({ purchases: [buy(1, 'СР1', 416, 60, { cancelledAt: '2026-12-10T10:30:00+03:00' })] });
    expect(rareCard(cancelled, facts(cancelled), 'СР1').state).toBe('buy');
  });

  test('игрушка дня: до 18:00 в продаже, места — все свободные на ёлке; купили или 18:00 — карточки нет', () => {
    const s = rich();
    const d = dayCard(s, facts(s), 'СР1');
    expect(d.state.status).toBe('open');
    expect(d.card?.item.code).toBe(502);
    expect(d.free).toHaveLength(66);
    const late = rich({ serverNow: '2026-12-10T18:00:00+03:00' });
    expect(dayCard(late, facts(late), 'СР1')).toMatchObject({ card: null, state: { status: 'gone' } });
    const bought = rich({ purchases: [buy(1, 'СР5', 502, 30, { date: '2026-12-10' })] });
    expect(dayCard(bought, facts(bought), 'СР1')).toMatchObject({ card: null, state: { status: 'bought', group: 'СР5' } });
  });

  test('игрушка дня и редкая на полной ёлке: место не нужно, ляжет подарком под ёлку', () => {
    expect(anywhereTarget([3, 40], null)).toBeNull();
    expect(anywhereTarget([3, 40], 40)).toEqual({ slot: 40, gift: false });
    expect(anywhereTarget([3, 40], 5)).toBeNull();
    // серверу нужно место 1…66; движок на полной ёлке всё равно кладёт игрушку подарком
    expect(anywhereTarget([], null)).toEqual({ slot: 1, gift: true });
    expect(confirmText(itemByCode(504)!, { slot: 1, gift: true })).toBe('Купить игрушку дня «Жар-птица» за 14 монет? Ёлка полная — она ляжет подарком под ёлку.');
    expect(confirmText(itemByCode(416)!, { slot: 1, gift: true })).toBe('Купить редкую «Царская мантия» за 14 монет? Ёлка полная — она ляжет подарком под ёлку.');
  });

  test('записка: как на сервере — до 60 знаков и не начинается с = + - @', () => {
    expect(noteError('За первую оплату декабря!')).toBeNull();
    expect(noteError('')).toBeNull();
    expect(noteError('  +1 к карме')).toBe('Записка не может начинаться с = + − @');
    expect(noteError('=1+1')).toBe('Записка не может начинаться с = + − @');
    expect(noteError('я'.repeat(61))).toBe('Записка длиннее 60 знаков');
  });

  test('вопрос и ошибки волны 2а', () => {
    expect(confirmText(itemByCode(504)!, { slot: 12 })).toBe('Повесить игрушку дня «Жар-птица» за 14 монет на место 12?');
    expect(confirmText(itemByCode(416)!, { slot: 40, employee: 'Иванов И.', note: 'Спасибо!' })).toBe('Повесить редкую «Царская мантия» за 14 монет на место 40? Посвящение: Иванов И.; записка: «Спасибо!»');
    expect(buyError(new ApiError('taken', 'x'))).toBe('Игрушку дня уже купила другая группа');
    expect(buyError(new ApiError('gone', 'x'))).toBe('Игрушка дня уже ушла — новая завтра');
    expect(buyError(new ApiError('changed', 'x'))).toBe('Игрушку дня сменили — посмотрите новую');
    expect(buyError(new ApiError('owned', 'x'))).toBe('Эта редкая игрушка у группы уже есть');
  });
});
