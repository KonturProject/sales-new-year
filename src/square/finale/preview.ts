/**
 * Предпросмотр финала (спека финала, раздел 8): админка открывает площадь в окне `index.html?preview=finale` и кладёт
 * данные в `window.__finalePreview` у себя; окно берёт их через `window.opener` (то же происхождение), на сервер не
 * ходит и ключа экрана не просит. ТВ ничего не видят.
 */
import type { Snapshot } from '@/data/api';
import type { DateStr } from '@/engine/types';
import type { DirectorSaid } from './director';
import { lookOf, type FinaleLook } from './looks';

export interface PreviewData {
  snapshot: Snapshot;
  /** «Считать по» из вкладки «Финал» */
  cutoff: DateStr;
  /** черновик фразы из поля (может быть не сохранён) */
  phrase: string;
  /** образы троих из полей вкладки (могут быть не сохранены); нет — как в снимке */
  look?: FinaleLook;
  /** фраза и наряд генерального директора из полей вкладки (могут быть не сохранены); нет — как в снимке */
  director?: DirectorSaid;
}

/** Окно админки кладёт данные сюда, окно предпросмотра читает. */
export const PREVIEW_KEY = '__finalePreview';

const isDate = (v: unknown): v is DateStr => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

/** Данные от окна, открывшего предпросмотр; открыли напрямую, чужое окно или не та форма — `null`. */
export function readPreview(w: Window): PreviewData | null {
  try {
    const d = (w.opener as Record<string, unknown> | null)?.[PREVIEW_KEY] as Partial<PreviewData> | undefined;
    if (!d || typeof d !== 'object') return null;
    const s = d.snapshot as Partial<Snapshot> | null | undefined;
    if (!s || typeof s !== 'object' || typeof s.serverNow !== 'string' || !Array.isArray(s.purchases)) return null;
    if (!isDate(d.cutoff) || typeof d.phrase !== 'string') return null;
    return d as PreviewData;
  } catch {
    return null;
  }
}

/**
 * Два снимка для ленты окна: `base` — площадь до финала (финала и команд экрана нет), `final` — тот же снимок с финалом
 * «сейчас» и черновиком фразы; образы людей и генеральный директор — из полей админки. Сначала `base` (базовая линия), потом `final` — и площадь играет церемонию.
 */
export function previewSnapshots(d: PreviewData, nowIso: string): { base: Snapshot; final: Snapshot } {
  const finaleLook = d.look ? lookOf(d.look) : d.snapshot.finaleLook ?? null;
  const finaleDirector = d.director ?? d.snapshot.finaleDirector ?? null;
  const base: Snapshot = { ...d.snapshot, serverNow: nowIso, finale: null, commands: [], finaleLook, finaleDirector };
  return { base, final: { ...base, finale: { cutoff: d.cutoff, at: nowIso }, finaleText: d.phrase } };
}
