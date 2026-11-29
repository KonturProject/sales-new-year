import type { DateStr, GroupCode, Level } from '@/engine/types';
import { parseStaffJson, type Failure, type JsonAbsence, type StaffItem } from './staffForm';

/** Причина исключения из рейтинга для тех, кто скрыт в «Питомцах»: там её не хранят, а админка без причины не примет. */
export const PETS_HIDDEN_REASON = 'как в «Питомцах»';

interface PetsEmployee {
  id: string;
  name: string;
  group: GroupCode;
  hireDate: DateStr | null;
  fireDate: DateStr | null;
  baseLevel: Level;
  hiddenFromRating: boolean;
}
interface PetsAbsence { employeeId: string; kind: JsonAbsence['kind']; from: DateStr; to: DateStr | null }
export interface PetsSnapshot { staff: PetsEmployee[]; absences: PetsAbsence[] }

/** Снимок «Питомцев» — объект со списками `staff` и `absences`; JSON штата этой игры — список. */
export const isPetsSnapshot = (data: unknown): data is PetsSnapshot =>
  typeof data === 'object' && data !== null && !Array.isArray(data)
  && Array.isArray((data as Record<string, unknown>).staff) && Array.isArray((data as Record<string, unknown>).absences);

const firedBefore = (e: PetsEmployee, start: DateStr) => !!e.fireDate && e.fireDate < start;

/**
 * Штат на игру из снимка «Питомцев». Уволенные до `start` переходят с датой увольнения: в игре они не участвуют, зато
 * файл воронки, где они ещё есть, не добавит их в штат новыми (иначе они раздули бы планы групп).
 * Отсутствия — только у работающих и только задевающие `start` и позже. Личные планы не переносятся: ноябрьские в
 * декабре не действуют, декабрьские приходят служебкой.
 */
export function staffFromPets(snapshot: PetsSnapshot, start: DateStr): StaffItem[] {
  return snapshot.staff
    .map((e) => {
      const item: StaffItem = { name: e.name, group: e.group, baseLevel: e.baseLevel };
      if (e.hireDate) item.hireDate = e.hireDate;
      if (e.fireDate) item.fireDate = e.fireDate;
      if (e.hiddenFromRating) Object.assign(item, { hiddenFromRating: true, hiddenReason: PETS_HIDDEN_REASON });
      const absences = snapshot.absences
        .filter((a) => a.employeeId === e.id && !firedBefore(e, start) && (a.to === null || a.to >= start))
        .map(({ kind, from, to }) => ({ kind, from, to }));
      if (absences.length) item.absences = absences;
      return item;
    });
}

/**
 * Файл для «Загрузить штат»: JSON штата этой игры или снимок «Питомцев» (тогда — `staffFromPets` и сколько в нём
 * работающих и уволенных до старта). Проверка у обоих одна — `parseStaffJson`.
 */
export function readStaffFile(text: string, start: DateStr): { items: StaffItem[]; fromPets: { active: number; fired: number } | null } | Failure {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { error: 'Файл не похож на JSON' };
  }
  if (!isPetsSnapshot(data)) {
    const items = parseStaffJson(text);
    return 'error' in items ? items : { items, fromPets: null };
  }
  const converted = staffFromPets(data, start);
  const items = parseStaffJson(JSON.stringify(converted));
  const fired = data.staff.filter((e) => firedBefore(e, start)).length;
  return 'error' in items ? items : { items, fromPets: { active: converted.length - fired, fired } };
}
