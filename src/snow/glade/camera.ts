/** Приближение крупного плана (спека части 4, раздел 6): фигура остаётся чёткой, фон чуть мягче. */
export const CLOSEUP_ZOOM = 1.8;

/** Подъезд к мешку, отъезд от мешка к кадру танца, отъезд на общий план — мс. */
export const CAM_MS = { approach: 700, back: 700, leave: 600 } as const;

/**
 * Приближение у мешка, пока в него сыплются конфеты (08.12): мешок — около 40 % высоты кадра, видно, как он
 * наполняется; не меньше 2,6 и не больше 3,4 — фон дальше расплывается.
 */
export const SACK_ZOOM = { min: 2.6, max: 3.4, share: 0.4 } as const;

/** Приближение у мешка шириной `w` (высота клетки листа та же) в кадре высотой `H`. */
export function sackZoom(w: number, H: number): number {
  return clamp((SACK_ZOOM.share * H) / w, SACK_ZOOM.min, SACK_ZOOM.max);
}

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

/** Центр кадра у мешка: середина открытого мешка по высоте (низ клетки `bottom`, ширина `w`), кадр прижат к краям поляны. */
export function sackCenter(sack: { x: number; bottom: number; w: number }, W: number, H: number, zoom: number): { x: number; y: number } {
  const halfW = W / zoom / 2;
  const halfH = H / zoom / 2;
  return { x: clamp(sack.x, halfW, W - halfW), y: clamp(sack.bottom - sack.w * 0.55, halfH, H - halfH) };
}
