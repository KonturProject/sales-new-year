import { describe, expect, test } from 'vitest';
import { flakeMotion } from './flakes';

describe('flakeMotion — снежинка миниатюры как CSS-анимация', () => {
  test('скорость как раньше: 2, 3, 4 % высоты в секунду по номеру — путь от −2 % до 100 % за 51, 34, 25,5 с', () => {
    expect(flakeMotion(0).dur).toBe(51);
    expect(flakeMotion(1).dur).toBe(34);
    expect(flakeMotion(2).dur).toBe(25.5);
    expect(flakeMotion(3).dur).toBe(51);
  });

  test('место по горизонтали прежнее: (i·37 + 11) % 100', () => {
    for (let i = 0; i < 14; i++) expect(flakeMotion(i).left).toBe((i * 37 + 11) % 100);
  });

  test('стартует с прежней высоты (i·53 + 7) % 100: отрицательная задержка — уже пройденная часть пути', () => {
    expect(flakeMotion(0).delay).toBeCloseTo(-4.5);
    expect(flakeMotion(1).delay).toBeCloseTo(-62 / 3);
    for (let i = 0; i < 14; i++) {
      const m = flakeMotion(i);
      const start = (i * 53 + 7) % 100;
      expect(m.delay).toBeLessThanOrEqual(0);
      expect(m.delay).toBeGreaterThan(-m.dur);
      expect(-2 + (-m.delay / m.dur) * 102).toBeCloseTo(start);
    }
  });
});
