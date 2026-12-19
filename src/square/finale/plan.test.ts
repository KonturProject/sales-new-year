import { describe, expect, test } from 'vitest';
import type { FinaleResult, NominationId } from '@/engine/finale';
import { GROUPS, type GroupCode } from '@/engine/types';
import { BEST_ORDER, bestLine, branchLine, ceremonyPlan, GRINCH_LINE, NOMINATION_NOTE, readHops, starLines } from './plan';

const NAMES: Record<string, string> = { e1: 'Иванова А.', e2: 'Петров Б.', e3: 'Сидорова В.', e5: 'Кузнецов Г.', e6: 'Орлова Д.', e9: 'Белов Е.', e22: 'Зайцева Ж.' };
const names = (id: string) => NAMES[id] ?? id;
const by = <T>(fn: (g: GroupCode) => T) => Object.fromEntries(GROUPS.map((g) => [g, fn(g)])) as Record<GroupCode, T>;
const IDS: Record<GroupCode, string> = { СР1: 'e1', СР2: 'e2', СР3: 'e3', СР5: 'e5', СР6: 'e6', СР9: 'e9' };
const NOMS: NominationId[] = ['plan', 'toys', 'house', 'long', 'quality', 'week'];

/** Финал «как в жизни»: у всех есть лучший, шесть номинаций по одной. */
function result(patch: Partial<FinaleResult> = {}): FinaleResult {
  return {
    cutoff: '2026-12-29',
    winners: ['СР1'],
    percents: by(() => 90),
    branch: { paid: 1234, percent: 96.44, toys: 87, treeFull: false },
    best: by((g) => ({ employeeIds: [IDS[g]], value: 20 })),
    nominations: NOMS.map((id, i) => ({ id, title: `T${i}`, groups: [GROUPS[i]!] })),
    ...patch,
  };
}

describe('ceremonyPlan: шаги церемонии', () => {
  test('семь шагов по порядку, музыка 1-1-1-1-2-3-3; при шести лучших и шести номинациях — всего 144–216 с', () => {
    const p = ceremonyPlan(result(), { names, lastWeek: { n: 5, winners: ['СР3'] } });
    expect(p.acts.map((a) => a.id)).toEqual(['night', 'branch', 'best', 'grinch', 'nominations', 'star', 'people', 'bow']);
    expect(p.acts.map((a) => a.music)).toEqual([1, 1, 1, 1, 2, 3, 3, 3]);
    const total = p.acts.reduce((s, a) => s + a.ms, 0);
    expect(total).toBeGreaterThanOrEqual(144_000);
    expect(total).toBeLessThanOrEqual(216_000);
  });

  test('лучшие — по кругу площади, группа без оплат пропущена, ничья — все имена', () => {
    const best = { ...result().best, СР6: { employeeIds: [], value: 0 }, СР2: { employeeIds: ['e2', 'e22'], value: 20 } };
    const p = ceremonyPlan(result({ best }), { names, lastWeek: { n: 5, winners: [] } });
    expect(p.best.map((b) => b.group)).toEqual(BEST_ORDER.filter((g) => g !== 'СР6'));
    expect(p.best.find((b) => b.group === 'СР2')!.names).toEqual(['Петров Б.', 'Зайцева Ж.']);
    expect(BEST_ORDER).toEqual(['СР1', 'СР2', 'СР6', 'СР9', 'СР5', 'СР3']);
  });

  test('шаг «лучшие»: 5 с на группу и 5 с на заход; без оплат у всех — шага нет', () => {
    const three = by((g) => (['СР1', 'СР5', 'СР9'].includes(g) ? { employeeIds: [IDS[g]], value: 3 } : { employeeIds: [], value: 0 }));
    expect(ceremonyPlan(result({ best: three }), { names, lastWeek: { n: 5, winners: [] } }).acts.find((a) => a.id === 'best')!.ms).toBe(20_000);
    const none = by(() => ({ employeeIds: [], value: 0 }));
    expect(ceremonyPlan(result({ best: none }), { names, lastWeek: { n: 5, winners: [] } }).acts.map((a) => a.id)).not.toContain('best');
  });

  test('последняя гирлянда: победители недели; без победителей — все шесть цветов', () => {
    expect(ceremonyPlan(result(), { names, lastWeek: { n: 5, winners: ['СР5', 'СР9'] } }).lastGarland).toEqual({ n: 5, colors: ['СР5', 'СР9'] });
    expect(ceremonyPlan(result(), { names, lastWeek: { n: 5, winners: [] } }).lastGarland).toEqual({ n: 5, colors: [...GROUPS] });
  });

  test('номинации — с пояснением и временем 7 с на каждую; «Дружная команда» — тоже', () => {
    const noms = [...result().nominations.slice(0, 2), { id: 'team' as const, title: 'Дружная команда', groups: ['СР3', 'СР5', 'СР6', 'СР9'] as GroupCode[] }];
    const p = ceremonyPlan(result({ nominations: noms }), { names, lastWeek: { n: 5, winners: [] } });
    expect(p.nominations.map((n) => n.id)).toEqual(['plan', 'toys', 'team']);
    for (const n of p.nominations) expect(n.note.length).toBeGreaterThan(5);
    expect(p.acts.find((a) => a.id === 'nominations')!.ms).toBe(21_000);
    for (const id of [...NOMS, 'team'] as NominationId[]) expect(NOMINATION_NOTE[id]).toBeTruthy();
  });

  test('звезда без победителя — пусто; большой салют = ёлка полная', () => {
    const p = ceremonyPlan(result({ winners: [], branch: { paid: 0, percent: 0, toys: 0, treeFull: false } }), { names, lastWeek: { n: 5, winners: [] } });
    expect(p.star).toEqual([]);
    expect(p.bigSalute).toBe(false);
    const full = ceremonyPlan(result({ winners: ['СР1', 'СР5'], branch: { paid: 900, percent: 101, toys: 120, treeFull: true } }), { names, lastWeek: { n: 5, winners: [] } });
    expect(full.star).toEqual(['СР1', 'СР5']);
    expect(full.bigSalute).toBe(true);
  });
});

describe('строки церемонии', () => {
  test('итог филиала: склонение, проценты с запятой (вниз до десятых), разряды', () => {
    expect(branchLine({ paid: 1, percent: 96.44, toys: 87, treeFull: false })).toBe('Вместе за декабрь — 1 оплата · 96,4 % плана · 87 игрушек на ёлке');
    expect(branchLine({ paid: 1234, percent: 100, toys: 1, treeFull: true })).toBe('Вместе за декабрь — 1 234 оплаты · 100 % плана · 1 игрушка на ёлке');
    expect(branchLine({ paid: 25, percent: 3.99, toys: 3, treeFull: false })).toBe('Вместе за декабрь — 25 оплат · 3,9 % плана · 3 игрушки на ёлке');
  });

  test('итог филиала набегает: доля k от чисел (оплаты и игрушки — целые, процент — до десятых вниз)', () => {
    const b = { paid: 238, percent: 74.8, toys: 65, treeFull: false };
    expect(branchLine(b, 0.5)).toBe('Вместе за декабрь — 119\u00a0оплат · 37,4\u00a0%\u00a0плана · 33\u00a0игрушки на ёлке');
    expect(branchLine(b, 0)).toBe('Вместе за декабрь — 0\u00a0оплат · 0\u00a0%\u00a0плана · 0\u00a0игрушек на ёлке');
    expect(branchLine(b, 1)).toBe(branchLine(b));
  });

  test('число и его слово не разрываются переносом (неразрывный пробел)', () => {
    expect(bestLine('СР1', ['Тест А.'], 8)).toMatch(/: Тест А\., 8\u00a0оплат$/);
    expect(bestLine('СР5', ['Тест А.', 'Тест Б.'], 11)).toMatch(/, по\u00a011\u00a0оплат$/);
    expect(branchLine({ paid: 238, percent: 74.8, toys: 65, treeFull: false })).toBe('Вместе за декабрь — 238\u00a0оплат · 74,8\u00a0%\u00a0плана · 65\u00a0игрушек на ёлке');
  });

  test('лучший результат группы: одно имя; ничья — «и», «по N»', () => {
    expect(bestLine('СР1', ['Иванова А.'], 23)).toBe('СР1 · Лев — лучший результат группы: Иванова А., 23 оплаты');
    expect(bestLine('СР5', ['Кузнецов Г.', 'Орлова Д.'], 11)).toBe('СР5 · Йода — лучший результат группы: Кузнецов Г. и Орлова Д., по 11 оплат');
    expect(bestLine('СР9', ['Белов Е.', 'Иванова А.', 'Петров Б.'], 1)).toBe('СР9 · Смурфетта — лучший результат группы: Белов Е., Иванова А. и Петров Б., по 1 оплате');
  });

  test('звезда: кто надевает и почему (процент победителя), ничья, нет победителя; общая победа — всегда', () => {
    const percents = { СР1: 98.14, СР2: 50, СР3: 104.29, СР5: 98.14, СР6: 70, СР9: 60 } as Record<GroupCode, number>;
    const common = 'Звезда горит на нашей ёлке — это общая победа. Спасибо всем, кто старался весь декабрь!';
    expect(starLines(['СР3'], percents)).toEqual({ who: 'Звезду надевает СР3 · Гринч — лучший процент плана: 104,2\u00a0%', common });
    expect(starLines(['СР1', 'СР5'], percents)).toEqual({ who: 'Звезду надевают СР1 · Лев и СР5 · Йода — по\u00a098,1\u00a0% плана', common });
    expect(starLines([], percents)).toEqual({ who: null, common });
  });

  test('надпись успевают прочитать: подскоков (≈1,1 с каждый) — по длине текста, от 5 до 9', () => {
    expect(readHops('СР1 · Лев — лучший результат группы: Иванова А., 23 оплаты')).toBe(5);
    expect(readHops('я'.repeat(98))).toBe(7);
    expect(readHops('я'.repeat(300))).toBe(9);
    expect(readHops('')).toBe(5);
  });

  test('Гринч без грусти: строки праздника', () => {
    expect(GRINCH_LINE).toEqual({ returned: 'Гринч вернул игрушки — праздник!', gift: 'Гринч дарит площади праздник!' });
  });
});
