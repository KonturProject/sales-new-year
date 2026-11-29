import { describe, expect, test } from 'vitest';
import { readStaffFile, staffFromPets, type PetsSnapshot } from './petsStaff';
import { parseStaffJson } from './staffForm';

const person = (over: Record<string, unknown>) => ({
  id: 'e1', name: 'Тестов Тест', shortName: 'Тестов Т.', group: 'СР1', hireDate: null, fireDate: null, baseLevel: 'experienced',
  hiddenFromRating: false, transfers: [], paymentPlan: 6, ...over,
});

describe('staffFromPets: штат на декабрь из снимка «Питомцев»', () => {
  const snapshot = {
    staff: [
      person({ id: 'e1' }),
      person({ id: 'e2', name: 'Ушедший Тест', fireDate: '2026-11-20' }),
      person({ id: 'e3', name: 'Новичкова Тест', group: 'СР5', baseLevel: 'rookie1', hireDate: '2026-11-17', paymentPlan: null }),
      person({ id: 'e4', name: 'Скрытов Тест', hiddenFromRating: true }),
      person({ id: 'e5', name: 'Уходящий Тест', fireDate: '2026-12-15' }),
    ],
    absences: [
      { employeeId: 'e1', kind: 'vacation', from: '2026-11-25', to: '2026-12-05' },
      { employeeId: 'e1', kind: 'sick', from: '2026-11-02', to: '2026-11-06' },
      { employeeId: 'e3', kind: 'other', from: '2026-12-10', to: null },
      { employeeId: 'e2', kind: 'sick', from: '2026-12-01', to: '2026-12-03' },
    ],
  } as unknown as PetsSnapshot;

  test('уволенные переходят с датой увольнения: в игре не участвуют, а воронка не вернёт их в штат новыми', () => {
    const list = staffFromPets(snapshot, '2026-12-01');
    expect(list.map((e) => e.name)).toEqual(['Тестов Тест', 'Ушедший Тест', 'Новичкова Тест', 'Скрытов Тест', 'Уходящий Тест']);
    expect(list.find((e) => e.name === 'Ушедший Тест')).toEqual({ name: 'Ушедший Тест', group: 'СР1', baseLevel: 'experienced', fireDate: '2026-11-20' });
    expect(list.find((e) => e.name === 'Уходящий Тест')).toMatchObject({ fireDate: '2026-12-15' });
  });

  test('уровень, дата приёма и группа — как были; ноябрьские личные планы не переносятся', () => {
    expect(staffFromPets(snapshot, '2026-12-01')[2]).toEqual({ name: 'Новичкова Тест', group: 'СР5', baseLevel: 'rookie1', hireDate: '2026-11-17', absences: [{ kind: 'other', from: '2026-12-10', to: null }] });
    expect(staffFromPets(snapshot, '2026-12-01').every((e) => !('paymentPlan' in e))).toBe(true);
  });

  test('отсутствия — только задевающие декабрь; скрытые из рейтинга — с причиной', () => {
    const [first, , , hidden] = staffFromPets(snapshot, '2026-12-01');
    expect(first!.absences).toEqual([{ kind: 'vacation', from: '2026-11-25', to: '2026-12-05' }]);
    expect(hidden).toMatchObject({ hiddenFromRating: true, hiddenReason: 'как в «Питомцах»' });
  });

  test('результат проходит проверку загрузки JSON в админке', () => {
    const list = staffFromPets(snapshot, '2026-12-01');
    expect(parseStaffJson(JSON.stringify(list))).toEqual(list);
  });
});

describe('readStaffFile: один вход для JSON штата и снимка «Питомцев»', () => {
  const pets = { ok: true, staff: [person({ id: 'e1' }), person({ id: 'e2', name: 'Ушедший Тест', fireDate: '2026-11-20' })], absences: [] };

  test('снимок «Питомцев» переводится в штат и говорит, сколько в нём уволенных до старта', () => {
    const read = readStaffFile(JSON.stringify(pets), '2026-12-01');
    expect(read).toEqual({
      items: [{ name: 'Тестов Тест', group: 'СР1', baseLevel: 'experienced' }, { name: 'Ушедший Тест', group: 'СР1', baseLevel: 'experienced', fireDate: '2026-11-20' }],
      fromPets: { active: 1, fired: 1 },
    });
  });

  test('обычный JSON штата проходит как раньше', () => {
    const list = [{ name: 'Тестов Тест', group: 'СР2', paymentPlan: 5 }];
    expect(readStaffFile(JSON.stringify(list), '2026-12-01')).toEqual({ items: list, fromPets: null });
  });

  test('ошибки — те же, что у JSON штата', () => {
    expect(readStaffFile('не json', '2026-12-01')).toEqual({ error: 'Файл не похож на JSON' });
    expect(readStaffFile(JSON.stringify({ ...pets, staff: [person({ group: 'СР4' })] }), '2026-12-01')).toMatchObject({ error: expect.stringContaining('Запись 1: группа') });
  });
});
