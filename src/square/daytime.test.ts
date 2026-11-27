import { describe, expect, test } from 'vitest';
import { SKY, skyAt } from './daytime';

const rgb = (c: number) => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
const between = (x: number, a: number, b: number) => x >= Math.min(a, b) && x <= Math.max(a, b);

describe('skyAt: сутки по Москве', () => {
  test('внутри отрезков — их облик', () => {
    expect(skyAt('08:30')).toEqual(SKY.утро);
    expect(skyAt('12:00')).toEqual(SKY.день);
    expect(skyAt('15:40')).toEqual(SKY.закат);
    expect(skyAt('19:00')).toEqual(SKY.вечер);
    expect(skyAt('23:30')).toEqual(SKY.ночь);
    expect(skyAt('03:00')).toEqual(SKY.ночь);
  });

  test('16:40 — посередине перехода от заката к вечеру (переход 20 минут от 16:30)', () => {
    const s = skyAt('16:40');
    expect(s).not.toEqual(SKY.закат);
    expect(s).not.toEqual(SKY.вечер);
    const [a, b, c] = [rgb(s.color), rgb(SKY.закат.color), rgb(SKY.вечер.color)];
    a.forEach((v, i) => expect(between(v, b[i]!, c[i]!)).toBe(true));
    expect(s.halo).toBeCloseTo((SKY.закат.halo + SKY.вечер.halo) / 2, 5);
  });

  test('переход кончается через 20 минут; в начале границы — ещё прежний облик', () => {
    expect(skyAt('16:50')).toEqual(SKY.вечер);
    expect(skyAt('16:30')).toEqual(SKY.закат);
    expect(skyAt('07:20')).toEqual(SKY.утро);
  });

  test('день светлее утра, ночь темнее вечера', () => {
    const sum = (c: number) => rgb(c).reduce((a, b) => a + b, 0);
    expect(sum(SKY.день.color)).toBeGreaterThan(sum(SKY.утро.color));
    expect(sum(SKY.ночь.color)).toBeLessThan(sum(SKY.вечер.color));
  });
});
