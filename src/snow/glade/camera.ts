/** Приближение крупного плана (спека части 4, раздел 6): фигура остаётся чёткой, фон чуть мягче. */
export const CLOSEUP_ZOOM = 1.8;

/** Подъезд, концовка танца после последней конфеты, отъезд на общий план — мс. */
export const CAM_MS = { approach: 700, outro: 1200, leave: 600 } as const;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * Центр кадра крупного плана в координатах поляны: между фигурой и мешком по горизонтали, по вертикали — между
 * самой высокой точкой (голова или верх мешка с надписью и местом появления конфет) и ногами. Кадр W/zoom × H/zoom
 * прижат к краям поляны: край фона не виден.
 */
export function closeupCenter(fig: { x: number; y: number; h: number }, sack: { x: number; top: number }, W: number, H: number, zoom: number): { x: number; y: number } {
  const top = Math.min(fig.y - fig.h, sack.top);
  const halfW = W / zoom / 2;
  const halfH = H / zoom / 2;
  return { x: clamp((fig.x + sack.x) / 2, halfW, W - halfW), y: clamp((top + fig.y) / 2, halfH, H - halfH) };
}

/** Видна ли точка `p` в кадре с центром `center` при приближении `zoom`. */
export function inFrame(center: { x: number; y: number }, W: number, H: number, zoom: number, p: { x: number; y: number }): boolean {
  return Math.abs(p.x - center.x) <= W / zoom / 2 && Math.abs(p.y - center.y) <= H / zoom / 2;
}
