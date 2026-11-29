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

/**
 * Штат на игру из снимка «Питомцев»: уволенные до `start` не переходят, отсутствия — только задевающие `start` и позже.
 * Личные планы не переносятся: ноябрьские в декабре не действуют, декабрьские приходят служебкой.
 */
export function staffFromPets(snapshot: PetsSnapshot, start: DateStr): StaffItem[] {
  return snapshot.staff
    .filter((e) => !e.fireDate || e.fireDate >= start)
    .map((e) => {
      const item: StaffItem = { name: e.name, group: e.group, baseLevel: e.baseLevel };
      if (e.hireDate) item.hireDate = e.hireDate;
      if (e.fireDate) item.fireDate = e.fireDate;
      if (e.hiddenFromRating) Object.assign(item, { hiddenFromRating: true, hiddenReason: PETS_HIDDEN_REASON });
      const absences = snapshot.absences
        .filter((a) => a.employeeId === e.id && (a.to === null || a.to >= start))
        .map(({ kind, from, to }) => ({ kind, from, to }));
      if (absences.length) item.absences = absences;
      return item;
    });
}

/**
 * Файл для «Загрузить штат»: JSON штата этой игры или снимок «Питомцев» (тогда — `staffFromPets` и сколько уволенных
 * пропущено). Проверка у обоих одна — `parseStaffJson`.
 */
export function readStaffFile(text: string, start: DateStr): { items: StaffItem[]; fromPets: { skipped: number } | null } | Failure {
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
  return 'error' in items ? items : { items, fromPets: { skipped: data.staff.length - converted.length } };
}
