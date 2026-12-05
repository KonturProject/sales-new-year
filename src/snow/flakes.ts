/**
 * Снежинка миниатюры за такт 1 с: вниз на 2–4 % высоты (по номеру). Ушла за нижний край — встаёт чуть выше верхнего;
 * в этот такт CSS-переход по `top` выключают, иначе она целую секунду плывёт вверх через всю поляну.
 */
export function flakeStep(top: number, i: number): { top: number; wrap: boolean } {
  const next = top + 2 + (i % 3);
  return next >= 100 ? { top: -2, wrap: true } : { top: next, wrap: false };
}
