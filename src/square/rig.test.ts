import { describe, expect, test } from 'vitest';
import { H, W } from './layout';
import { MAX_ZOOM, planRect, Rig } from './rig';

const cam = () => {
  const c = { zoom: 1, cx: 0, cy: 0, setZoom(z: number) { c.zoom = z; return c; }, centerOn(x: number, y: number) { c.cx = x; c.cy = y; return c; } };
  return c;
};
const settle = (r: Rig) => { for (let i = 0; i < 400; i++) r.update(50); };

describe('Rig: камера площади', () => {
  test('общий план: вся площадь по ширине экрана 16:9', () => {
    const c = cam();
    const r = new Rig(c, () => ({ width: 1920, height: 1080 }));
    settle(r);
    expect(c.zoom).toBeCloseTo(Math.min(1920 / W, 1080 / H), 3);
    expect(c.cx).toBeCloseTo(W / 2, 0);
  });

  test('широкое низкое окно ноутбука: площадь целиком, поля по бокам, ничего не срезано', () => {
    const c = cam();
    const r = new Rig(c, () => ({ width: 1604, height: 760 }));
    settle(r);
    expect(c.zoom).toBeCloseTo(760 / H, 4);
    expect(c.cx).toBeCloseTo(W / 2, 0);
    expect(c.cy).toBeCloseTo(H / 2, 0);
    const rect = planRect(1604, 760);
    expect(rect.top).toBeCloseTo(0, 3);
    expect(rect.bottom).toBeCloseTo(0, 3);
    expect(rect.left).toBeCloseTo((1604 - W * (760 / H)) / 2, 3);
    expect(rect.right).toBeCloseTo(rect.left, 3);
  });

  test('окно 4:3: площадь по ширине, сверху и снизу поля', () => {
    const rect = planRect(1024, 768);
    expect(rect.left).toBeCloseTo(0, 3);
    expect(rect.right).toBeCloseTo(0, 3);
    expect(rect.top).toBeGreaterThan(0);
    expect(rect.top + rect.bottom + H * (1024 / W)).toBeCloseTo(768, 3);
  });

  test(`наезд не больше ×${MAX_ZOOM} от общего плана`, () => {
    const c = cam();
    const r = new Rig(c, () => ({ width: 1920, height: 1080 }));
    const fit = Math.min(1920 / W, 1080 / H);
    r.look(1000, 800, 2.6);
    settle(r);
    expect(c.zoom).toBeCloseTo(fit * MAX_ZOOM, 3);
  });

  test('камера не выезжает за площадь', () => {
    const c = cam();
    const r = new Rig(c, () => ({ width: 1366, height: 768 }));
    r.look(0, 0, 2);
    settle(r);
    const hw = 1366 / 2 / c.zoom;
    const hh = 768 / 2 / c.zoom;
    expect(c.cx).toBeGreaterThanOrEqual(hw - 0.5);
    expect(c.cy).toBeGreaterThanOrEqual(hh - 0.5);
  });

  test('следит за маскотом, пока его не сменят', () => {
    const c = cam();
    const r = new Rig(c, () => ({ width: 1920, height: 1080 }));
    const m = { x: 1600, y: 1000, lift: 0 };
    r.follow(m, 1.8);
    settle(r);
    m.x = 1700;
    settle(r);
    expect(c.cx).toBeCloseTo(1700, 0);
    r.wide();
    settle(r);
    expect(c.cx).toBeCloseTo(W / 2, 0);
  });
});
