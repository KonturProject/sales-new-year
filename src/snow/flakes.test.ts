import { describe, expect, test } from 'vitest';
import { flakeStep } from './flakes';

describe('flakeStep — снежинка миниатюры за такт', () => {
  test('падает вниз на 2–4 % по номеру, без переноса', () => {
    expect(flakeStep(10, 0)).toEqual({ top: 12, wrap: false });
    expect(flakeStep(10, 2)).toEqual({ top: 14, wrap: false });
  });

  test('ушла за нижний край — переносится чуть выше верхнего края, и переход по top в этот такт не нужен', () => {
    expect(flakeStep(99, 1)).toEqual({ top: -2, wrap: true });
    expect(flakeStep(98, 0)).toEqual({ top: -2, wrap: true });
  });

  test('после переноса снова падает', () => {
    expect(flakeStep(-2, 0)).toEqual({ top: 0, wrap: false });
  });
});
