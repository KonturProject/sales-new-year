import { describe, expect, test } from 'vitest';
import type { Employee } from '@/engine/staff';
import { readMemo, rowsFromText } from './memoPlans';

const emp = (id: string, name: string, group: Employee['group'], over: Partial<Employee> = {}): Employee => ({
  id, name, shortName: name, group, hireDate: null, fireDate: null, baseLevel: 'experienced', hiddenFromRating: false, transfers: [], paymentPlan: null, ...over,
});

const staff: Employee[] = [
  emp('a', 'Альфов Тест Тестович', 'СР2'),
  emp('b', 'Бетова Проба Пробовна', 'СР2', { paymentPlan: 6 }),
  emp('c', 'Гаммов Опыт Опытович', 'СР3', { baseLevel: 'rookie1' }),
  emp('d', 'Дельтов Пример Примерович', 'СР3', { hireDate: '2026-10-01' }),
  emp('e', 'Эпсилонов Новый Новович', 'СР3', { baseLevel: 'rookie1' }),
  emp('f', 'Ушедший Старый Старович', 'СР2', { fireDate: '2026-11-20' }),
];

// служебка как в Excel: шапка, строка группы с планом группы, люди с номером, вакансия, итоги внизу
const memo = [
  ['Служебная записка'],
  ['Прошу утвердить плановые показатели на период с 01 по 31 декабря 2026 года'],
  ['Группа', '', 'Дата приема', 'Стаж, мес.', 'Стаж', 'План, шт.', 'План, руб.'],
  ['ОП_Тверь_СР2_Тестовая', '', 'Дата приема', 'Стаж, мес.', 'Стаж', 50, 900000],
  [1, 'Альфов Тест Тестович ', 46000, 13, '6+', 6, 120000],
  [2, 'Бетова Проба Пробовна', 45500, 28.47, '6+', 5.5, 110000],
  [3, 'Вакансия ', '', '', '', 2, 40000],
  ['ОП_Тверь_СР3_Проба', '', 'Дата приема', 'Стаж, мес.', 'Стаж', 40, 800000],
  [1, 'Гаммов Опыт', 46300, 1.6, '1мес', 2, 40000],
  [2, 'Дельтов Пример Примерович', 46100, 8.5, '6+', 6, 120000],
  [3, 'Незнаев Кто Ктович', 46200, 4, '4-5мес', 4, 80000],
  ['', '', '', '', 'Итого', 90, 1700000],
];
const START = '2026-12-01';

describe('readMemo: планы из служебки', () => {
  const r = readMemo(memo, staff, { start: START });

  test('столбец плана — по заголовку «План, шт.», не «План, руб.» и не стаж', () => {
    expect(r.planColumn).toBe(5);
    expect(r.columns.find((c) => c.index === 5)?.title).toBe('План, шт.');
  });

  test('люди находятся по полному ФИО и по фамилии с именем; записываются под именем из штата', () => {
    expect(r.plans).toEqual([
      { name: 'Альфов Тест Тестович', group: 'СР2', plan: 6, was: null },
      { name: 'Бетова Проба Пробовна', group: 'СР2', plan: 5.5, was: 6 },
      { name: 'Гаммов Опыт Опытович', group: 'СР3', plan: 2, was: null },
      { name: 'Дельтов Пример Примерович', group: 'СР3', plan: 6, was: null },
    ]);
    // кроме вакансий, все записи — под именем из штата: незнакомое ФИО setStaff добавил бы новым сотрудником
    expect(r.patches.filter((p) => !p.name.startsWith('Вакансия')).every((p) => staff.some((e) => e.name === p.name))).toBe(true);
  });

  test('строки групп, вакансии и итоги не становятся людьми', () => {
    expect(r.vacancies).toBe(1);
    expect(r.plans.some((p) => p.plan === 50 || p.plan === 40)).toBe(false);
    expect(r.unknown).toEqual([{ text: 'Незнаев Кто Ктович', hint: null }]);
  });

  test('даты приёма: пустые заполняются, расхождения не трогаются; новички без даты считаются', () => {
    const byName = Object.fromEntries(r.patches.map((p) => [p.name, p]));
    expect(byName['Альфов Тест Тестович']).toEqual({ name: 'Альфов Тест Тестович', paymentPlan: 6, hireDate: '2025-12-09' });
    expect(byName['Дельтов Пример Примерович']).toEqual({ name: 'Дельтов Пример Примерович', paymentPlan: 6 });
    expect(r.hireFilled).toBe(3);
    expect(r.hireDiffers).toBe(1);
    expect(r.rookiesWithoutDate).toBe(1);
    // принят 05.10: к старту прошло больше четырёх недель — по правилу 2+2 недели он опытный
    expect(r.becomeExperienced).toBe(1);
  });

  test('кого нет в служебке — список; уволенных до старта в нём нет', () => {
    expect(r.missing).toEqual([{ name: 'Эпсилонов Новый Новович', group: 'СР3' }]);
  });

  test('период из заголовка; не тот месяц — предупреждение', () => {
    expect(r.period).toBe('с 01 по 31 декабря 2026');
    expect(r.wrongMonth).toBe(false);
    const nov = memo.map((row) => row.map((c) => (typeof c === 'string' ? c.replace('31 декабря', '30 ноября') : c)));
    expect(readMemo(nov, staff, { start: START })).toMatchObject({ period: 'с 01 по 30 ноября 2026', wrongMonth: true });
  });

  test('у одного человека два разных плана — не записываем, показываем', () => {
    const twice = [...memo, [9, 'Альфов Тест Тестович', 46000, 13, '6+', 4, 80000]];
    const t = readMemo(twice, staff, { start: START });
    expect(t.conflicts).toEqual(['Альфов Тест Тестович']);
    expect(t.patches.some((p) => p.name === 'Альфов Тест Тестович')).toBe(false);
  });

  test('похожий в штате — подсказка, но не запись', () => {
    const typo = [...memo.slice(0, 4), [1, 'Альфов Тост Тестович', 46000, 13, '6+', 6, 120000]];
    const t = readMemo(typo, staff, { start: START });
    expect(t.unknown).toEqual([{ text: 'Альфов Тост Тестович', hint: 'Альфов Тест Тестович' }]);
    expect(t.patches.some((p) => p.name === 'Альфов Тест Тестович')).toBe(false);
  });

  test('другой филиал в той же служебке пропускается, если у групп Твери указан город', () => {
    const both = [...memo.slice(0, 3), ['ОП_Москва_СР2_Столичная', '', '', '', '', 40, 0], [1, 'Альфов Тест Тестович', 46000, 13, '6+', 3, 0], ...memo.slice(3)];
    const t = readMemo(both, staff, { start: START });
    expect(t.otherBranch).toBe(1);
    expect(t.plans.find((p) => p.name === 'Альфов Тест Тестович')?.plan).toBe(6);
    expect(t.conflicts).toEqual([]);
  });

  test('в служебке другая группа — план пишется, расхождение видно', () => {
    const t = readMemo([...memo.slice(0, 4), [1, 'Дельтов Пример Примерович', 46100, 8.5, '6+', 6, 0]], staff, { start: START });
    expect(t.groupMoved).toEqual([{ name: 'Дельтов Пример Примерович', memo: 'СР2', staff: 'СР3' }]);
    expect(t.plans.map((p) => p.name)).toEqual(['Дельтов Пример Примерович']);
  });
});

describe('без заголовка: выбор столбца', () => {
  const bare = [
    [1, 'Альфов Тест Тестович', 13, 6],
    [2, 'Бетова Проба Пробовна', 28.5, 5],
  ];

  test('столбцы-кандидаты с примерами; без выбора план не пишется, даты — тоже нет', () => {
    const r = readMemo(bare, staff, { start: START });
    expect(r.planColumn).toBeNull();
    expect(r.columns).toEqual([
      { index: 2, title: 'Столбец 3', count: 2, samples: ['13', '28,5'] },
      { index: 3, title: 'Столбец 4', count: 2, samples: ['6', '5'] },
    ]);
    expect(r.patches).toEqual([]);
  });

  test('выбранный столбец даёт планы', () => {
    const r = readMemo(bare, staff, { start: START, planColumn: 3 });
    expect(r.plans.map((p) => p.plan)).toEqual([6, 5]);
  });
});

describe('rowsFromText: таблица, вставленная из Excel', () => {
  test('строки по переводу строки, ячейки по табуляции, числа с запятой и даты — как в Excel', () => {
    const rows = rowsFromText('Группа\t\tДата приема\tПлан, шт.\r\n1\tАльфов Тест Тестович\t09.12.2025\t5,5\n\n');
    expect(rows).toEqual([['Группа', '', 'Дата приема', 'План, шт.'], ['1', 'Альфов Тест Тестович', '09.12.2025', '5,5']]);
    const r = readMemo(rows, staff, { start: START });
    expect(r.plans).toEqual([{ name: 'Альфов Тест Тестович', group: 'СР2', plan: 5.5, was: null }]);
    expect(r.patches.find((p) => p.name === 'Альфов Тест Тестович')).toEqual({ name: 'Альфов Тест Тестович', paymentPlan: 5.5, hireDate: '2025-12-09' });
  });
});

describe('вакансии и план группы = итог служебки (решение владельца 30.11)', () => {
  test('вакансия с планом — строка штата «Вакансия СР2-1»: план в плане группы, скрыта из рейтинга; без плана — нет', () => {
    const r = readMemo([...memo, ['', 'Вакансия', '', '', '', '', 0]], staff, { start: START });
    expect(r.vacancyPlans).toEqual([{ group: 'СР2', plan: 2 }]);
    expect(r.patches.find((p) => p.name === 'Вакансия СР2-1')).toEqual({
      name: 'Вакансия СР2-1', group: 'СР2', baseLevel: 'experienced', paymentPlan: 2, hiddenFromRating: true, hiddenReason: 'вакансия по служебке',
    });
    expect(r.newVacancies).toBe(1);
  });

  test('кого нет в служебке — план 0: их план внутри итога группы', () => {
    const r = readMemo(memo, staff, { start: START });
    expect(r.patches.find((p) => p.name === 'Эпсилонов Новый Новович')).toEqual({ name: 'Эпсилонов Новый Новович', paymentPlan: 0 });
    expect(r.patches.some((p) => p.name === 'Ушедший Старый Старович')).toBe(false);
  });

  test('итоги групп: по служебке и сколько выйдет у нас', () => {
    const r = readMemo(memo, staff, { start: START });
    expect(r.groupTotals).toEqual({ СР2: 50, СР3: 40 });
    expect(r.ourTotals).toMatchObject({ СР2: 13.5, СР3: 8 });
  });

  test('повторная загрузка: те же вакансии обновляются, лишние получают план 0', () => {
    const withVac = [...staff,
      emp('v1', 'Вакансия СР2-1', 'СР2', { paymentPlan: 1, hiddenFromRating: true }),
      emp('v2', 'Вакансия СР2-2', 'СР2', { paymentPlan: 2, hiddenFromRating: true })];
    const r = readMemo(memo, withVac, { start: START });
    expect(r.patches.filter((p) => p.name.startsWith('Вакансия'))).toEqual([
      { name: 'Вакансия СР2-1', paymentPlan: 2 },
      { name: 'Вакансия СР2-2', paymentPlan: 0 },
    ]);
    expect(r.newVacancies).toBe(0);
    expect(r.missing.some((m) => m.name.startsWith('Вакансия'))).toBe(false);
  });
});
