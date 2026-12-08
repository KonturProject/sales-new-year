import { expect, test } from 'vitest';
import { CAM_MS, CLOSEUP_ZOOM, closeupCenter, inFrame, SACK_ZOOM, sackCenter, sackZoom } from './camera';

// ноутбук 1366×768: коробка поляны ≈1318×650; СР6 — передний ряд слева, мешок за спиной
const W = 1318;
const H = 650;
const fig = { x: 514, y: 578, h: 179 };
const sack = { x: 442, top: 420 };

test('приближение и длительности — как в спеке', () => {
  expect(CLOSEUP_ZOOM).toBe(1.8);
  expect(CAM_MS).toEqual({ approach: 700, back: 700, leave: 600 });
});

test('центр между фигурой и мешком', () => {
  const c = closeupCenter(fig, sack, W, H, CLOSEUP_ZOOM);
  expect(c.x).toBeGreaterThanOrEqual(sack.x);
  expect(c.x).toBeLessThanOrEqual(fig.x);
});

test('в кадре голова, ноги и верх мешка', () => {
  for (const [f, s] of [[fig, sack], [{ x: 500, y: 370, h: 140 }, { x: 420, top: 250 }]] as const) {
    const c = closeupCenter(f, s, W, H, CLOSEUP_ZOOM);
    expect(inFrame(c, W, H, CLOSEUP_ZOOM, { x: f.x, y: f.y - f.h })).toBe(true);
    expect(inFrame(c, W, H, CLOSEUP_ZOOM, { x: f.x, y: f.y })).toBe(true);
    expect(inFrame(c, W, H, CLOSEUP_ZOOM, { x: s.x, y: s.top })).toBe(true);
  }
});

test('у края — кадр прижат к фону, край не виден', () => {
  const left = closeupCenter({ x: 40, y: 300, h: 140 }, { x: 10, top: 200 }, W, H, CLOSEUP_ZOOM);
  expect(left.x).toBeCloseTo(W / CLOSEUP_ZOOM / 2, 6);
  const low = closeupCenter({ x: 600, y: 648, h: 179 }, { x: 540, top: 500 }, W, H, CLOSEUP_ZOOM);
  expect(low.y).toBeCloseTo(H - H / CLOSEUP_ZOOM / 2, 6);
  const right = closeupCenter({ x: 1300, y: 300, h: 140 }, { x: 1310, top: 200 }, W, H, CLOSEUP_ZOOM);
  expect(right.x).toBeCloseTo(W - W / CLOSEUP_ZOOM / 2, 6);
});

test('inFrame: точка за краем кадра — не в кадре', () => {
  const c = { x: 600, y: 400 };
  expect(inFrame(c, W, H, 2, { x: 600 + W / 4 - 1, y: 400 })).toBe(true);
  expect(inFrame(c, W, H, 2, { x: 600 + W / 4 + 1, y: 400 })).toBe(false);
  expect(inFrame(c, W, H, 2, { x: 600, y: 400 - H / 4 - 1 })).toBe(false);
});

test('у мешка: мешок — около 40 % высоты кадра, приближение 2,6–3,4', () => {
  expect(SACK_ZOOM).toEqual({ min: 2.6, max: 3.4, share: 0.4 });
  expect(sackZoom(90, H)).toBeCloseTo(0.4 * H / 90, 9);
  expect(sackZoom(40, H)).toBe(3.4);
  expect(sackZoom(200, H)).toBe(2.6);
});

test('у мешка: центр — середина мешка по высоте', () => {
  expect(sackCenter({ x: 442, bottom: 560, w: 90 }, W, H, 2.6)).toEqual({ x: 442, y: 560 - 90 * 0.55 });
});

test('у мешка: кадр прижат к краям поляны, край фона не виден', () => {
  const z = 3;
  const c = sackCenter({ x: 20, bottom: 40, w: 90 }, W, H, z);
  expect(c.x).toBeCloseTo(W / z / 2, 9);
  expect(c.y).toBeCloseTo(H / z / 2, 9);
  const d = sackCenter({ x: W - 5, bottom: H, w: 90 }, W, H, z);
  expect(d.x).toBeCloseTo(W - W / z / 2, 9);
  expect(d.y).toBeCloseTo(H - H / z / 2, 9);
});
