import { describe, expect, test } from 'vitest';
import { GUEST_LINES, HOST_LINES, shopDialog } from './dialog';

describe('shopDialog: разговор у прилавка при покупке', () => {
  test('одна и та же покупка — одни и те же реплики на всех экранах', () => {
    expect(shopDialog(17)).toEqual(shopDialog(17));
  });

  test('реплики разные: на десяти покупках подряд не меньше шести разных пар и все реплики гостя встречаются', () => {
    const pairs = Array.from({ length: 10 }, (_, i) => shopDialog(100 + i));
    expect(new Set(pairs.map((p) => `${p.guest}|${p.host}`)).size).toBeGreaterThanOrEqual(6);
    const many = Array.from({ length: 200 }, (_, i) => shopDialog(i));
    expect(new Set(many.map((p) => p.guest)).size).toBe(GUEST_LINES.length);
    expect(new Set(many.map((p) => p.host)).size).toBe(HOST_LINES.length);
  });

  test('реплики короткие — помещаются в пузырь над головой', () => {
    for (const line of [...GUEST_LINES, ...HOST_LINES]) expect(line.length).toBeLessThanOrEqual(30);
  });

  test('образец владельца есть: «Продажечку получил!» — «Отлично!»', () => {
    expect(GUEST_LINES).toContain('Продажечку получил!');
    expect(HOST_LINES).toContain('Отлично!');
  });
});
