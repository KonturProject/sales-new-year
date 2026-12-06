import { existsSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { LINES } from './lines';

const SOURCE = 'docs/superpowers/snow-lines.md';
const words = (s: string) => s.split(/\s+/).filter((w) => w && w !== '—');

test('реплики: ровно 64, номера 1…64 по порядку', () => {
  expect(LINES.map((l) => l.id)).toEqual(Array.from({ length: 64 }, (_, i) => i + 1));
});

test('реплики: в каждой 2–7 слов, без звёздочек и лишних пробелов', () => {
  for (const l of LINES) {
    const n = words(l.text).length;
    expect(n, `№ ${l.id}: ${l.text}`).toBeGreaterThanOrEqual(2);
    expect(n, `№ ${l.id}: ${l.text}`).toBeLessThanOrEqual(7);
    expect(l.text).not.toContain('★');
    expect(l.text).toBe(l.text.trim());
  }
});

test('реплики: никто не говорит об отстающих, местах и «кто хуже»', () => {
  for (const l of LINES) expect(l.text.toLowerCase(), `№ ${l.id}`).not.toMatch(/отста|последн|хуже|мест[оа]/);
});

test('реплики: общих (без своей группы) по поводам и ролям — как в утверждённом списке', () => {
  const count = (t: string, r: string) => LINES.filter((l) => !l.group && l.triggers.includes(t as never) && l.role === r).length;
  expect(count('greet', 'opener')).toBe(4);
  expect(count('greet', 'reply')).toBe(5);
  expect(count('charge', 'self')).toBe(6);
  expect(count('charge', 'neighbor')).toBe(5);
  expect(count('near', 'self')).toBe(6);
  expect(count('plan', 'self')).toBe(6);
  expect(count('over', 'self')).toBe(6);
  expect(count('quiet', 'any')).toBe(8);
  expect(LINES.filter((l) => l.group).length).toBe(18);
});

test('реплики: разметка особых — «своя» 14 и 15, «меньше половины» 40, «мешок пустой» 44, Лев 48 — начало дня и тишина', () => {
  const by = (id: number) => LINES[id - 1];
  expect([by(14).cond, by(15).cond]).toEqual(['own', 'own']);
  expect(by(40).cond).toBe('lowHalf');
  expect(by(44).cond).toBe('empty');
  expect(LINES.filter((l) => l.cond).map((l) => l.id)).toEqual([14, 15, 40, 44]);
  expect(by(48)).toMatchObject({ group: 'СР1', role: 'any', triggers: ['greet', 'quiet'] });
  expect(by(60)).toMatchObject({ group: 'СР6', role: 'self', triggers: ['near'] });
  expect(by(55)).toMatchObject({ group: 'СР3', role: 'self', triggers: ['over'] });
});

/** Слова в коде — слово в слово как в утверждённом списке (файл локальный: в git его нет). */
test.skipIf(!existsSync(SOURCE))('реплики: тексты совпадают с утверждённым списком snow-lines.md', () => {
  const approved = new Map<number, string>();
  for (const row of readFileSync(SOURCE, 'utf8').split(/\r?\n/)) {
    const cells = row.split('|').map((c) => c.trim()).filter(Boolean);
    if (cells.length < 2 || !/^\d+$/.test(cells[0])) continue;
    approved.set(Number(cells[0]), cells[cells.length - 1].replace('★', '').trim());
  }
  expect(approved.size).toBe(64);
  for (const l of LINES) expect(l.text, `№ ${l.id}`).toBe(approved.get(l.id));
});
