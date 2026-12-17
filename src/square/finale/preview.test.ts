import { describe, expect, test } from 'vitest';
import { demoSnapshot } from '@/demo/demo';
import { previewSnapshots, readPreview, type PreviewData } from './preview';

const NOW = '2026-12-20T15:00:00+03:00';
function data(): PreviewData {
  const snapshot = { ...demoSnapshot('late'), finale: { cutoff: '2026-12-18', at: '2026-12-19T13:00:00+03:00' }, commands: [{ id: 3, at: NOW, kind: 'salute' as const, group: null }] };
  return { snapshot, cutoff: '2026-12-19', phrase: 'Черновик фразы' };
}
const win = (opener: unknown) => ({ opener }) as unknown as Window;

describe('previewSnapshots: финал на окне предпросмотра', () => {
  test('до — без финала и без команд экрана; после — финал по дате из админки и черновик фразы', () => {
    const { base, final } = previewSnapshots(data(), NOW);
    expect(base.finale).toBeNull();
    expect(base.commands).toEqual([]);
    expect(base.serverNow).toBe(NOW);
    expect(final.finale).toEqual({ cutoff: '2026-12-19', at: NOW });
    expect(final.finaleText).toBe('Черновик фразы');
    expect(final.commands).toEqual([]);
    expect(final.purchases).toBe(base.purchases);
  });
});

describe('readPreview: данные от окна админки', () => {
  test('есть — берёт', () => {
    const d = data();
    expect(readPreview(win({ __finalePreview: d }))).toBe(d);
  });

  test('окно открыто напрямую, без админки — null', () => {
    expect(readPreview(win(null))).toBeNull();
    expect(readPreview(win({}))).toBeNull();
  });

  test('чужое окно (доступ бросает) или неверная форма — null', () => {
    const throwing = { get __finalePreview() { throw new Error('cross-origin'); } };
    expect(readPreview(win(throwing))).toBeNull();
    expect(readPreview(win({ __finalePreview: { snapshot: {}, cutoff: 5, phrase: '' } }))).toBeNull();
    expect(readPreview(win({ __finalePreview: { snapshot: null, cutoff: '2026-12-19', phrase: '' } }))).toBeNull();
    expect(readPreview(win({ __finalePreview: { ...data(), cutoff: '19.12' } }))).toBeNull();
  });
});
