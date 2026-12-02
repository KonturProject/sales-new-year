import { describe, expect, test } from 'vitest';
import { CATALOG, type RoomPlace } from '@/engine/catalog';
import { GROUPS } from '@/engine/types';
import { ITEM_FIT, mascotBox, ROOM_SCENE, thingBox, TREE_ART, treeBox, type Box, type Mount } from './layout';
import { THING_SIZE } from './thingSize';

const left = (b: Box) => b.x - b.w / 2;
const right = (b: Box) => b.x + b.w / 2;
const top = (b: Box) => b.y - b.h;
const overlap = (a: Box, b: Box) =>
  Math.max(0, Math.min(right(a), right(b)) - Math.max(left(a), left(b))) * Math.max(0, Math.min(a.y, b.y) - Math.max(top(a), top(b)));
const area = (b: Box) => b.w * b.h;
const side = (a: Box, b: Box) => Math.min(right(a), right(b)) - Math.max(left(a), left(b)) > 0;

const MOUNTS: Record<RoomPlace, readonly Mount[]> = {
  fireplace: ['against'], corner: ['against'], sofa: ['floor'], table: ['floor'], rug: ['rug'],
  wall: ['wall'], shelves: ['wall'], smalls: ['sill'], light: ['aboveWindow', 'ceiling'], window: ['onWindow', 'sill'],
};
const roomItems = CATALOG.filter((i) => i.place);

describe('вещи комнаты: размер картинки и крепление', () => {
  test('every room item has a size and a fit', () => {
    expect(roomItems).toHaveLength(51);
    for (const i of roomItems) {
      expect(THING_SIZE[i.code], `размер ${i.code}`).toBeDefined();
      const fit = ITEM_FIT[i.code];
      expect(fit, `крепление ${i.code}`).toBeDefined();
      expect(MOUNTS[i.place!], `${i.code} на месте ${i.place}`).toContain(fit!.mount);
      expect(fit!.size).toBeGreaterThan(0);
      if (fit!.mount === 'floor') expect(fit!.foot, `опора ${i.code}`).toBeGreaterThan(0);
    }
  });
});

const codes = (p: RoomPlace) => roomItems.filter((i) => i.place === p).map((i) => i.code);
const WINDOW_ON_SILL = new Set(codes('window').filter((c) => ITEM_FIT[c]!.mount === 'sill'));

describe.each(GROUPS)('комната %s: правила владельца 02.12', (g) => {
  const s = ROOM_SCENE[g];
  const at = (p: RoomPlace, code: number, win?: number) => thingBox(s, p, code, win);
  const all = (p: RoomPlace) => codes(p).map((c) => ({ c, b: at(p, c) }));
  const winRect: Box = { x: (s.window.x0 + s.window.x1) / 2, y: s.window.sill, w: s.window.x1 - s.window.x0, h: s.window.sill - s.window.top, z: 0 };
  const tree = treeBox(s);
  const mascot = mascotBox(s);

  test('ничего не обрезано краем кадра', () => {
    const boxes: [string, Box][] = (Object.keys(MOUNTS) as RoomPlace[]).flatMap((p) => all(p).map(({ c, b }): [string, Box] => [`${p} ${c}`, b]));
    for (const w of codes('window')) for (const c of codes('smalls')) boxes.push([`мелочь ${c} при окне ${w}`, at('smalls', c, w)]);
    boxes.push(['ёлка', tree], ['маскот', mascot]);
    for (const [name, b] of boxes) {
      expect(left(b), name).toBeGreaterThanOrEqual(0);
      expect(right(b), name).toBeLessThanOrEqual(1);
      expect(top(b), name).toBeGreaterThanOrEqual(0);
      expect(b.y, name).toBeLessThanOrEqual(1);
    }
  });

  test('опора на полу: диван, стол и заборчик ёлки целиком на полу; камин и угол — у стены', () => {
    for (const p of ['sofa', 'table'] as const) for (const { c, b } of all(p)) expect(b.y - ITEM_FIT[c]!.foot! * b.h, `${p} ${c}`).toBeGreaterThanOrEqual(s.floor + 0.01);
    expect(tree.y - TREE_ART.foot * tree.h, 'заборчик ёлки').toBeGreaterThanOrEqual(s.floor + 0.01);
    for (const p of ['fireplace', 'corner'] as const) for (const { b } of all(p)) expect(b.y).toBeGreaterThan(s.floor);
  });

  test('подоконник: низ на светлой кромке; мелочь не задевает вещь окна и стоит между шторами', () => {
    for (const w of codes('window')) {
      const win = at('window', w);
      for (const c of codes('smalls')) {
        const small = at('smalls', c, w);
        expect(small.y).toBeCloseTo(s.window.sill, 6);
        if (WINDOW_ON_SILL.has(w) || w === 206) expect(overlap(small, win), `мелочь ${c} и окно ${w}`).toBe(0);
        if (w === 217) {
          expect(left(small), `мелочь ${c} на шторе`).toBeGreaterThanOrEqual(win.x - win.w * 0.2);
          expect(right(small), `мелочь ${c} на шторе`).toBeLessThanOrEqual(win.x + win.w * 0.2);
        }
      }
    }
  });

  test('настенное не задевает самое высокое под ним: стена над камином, полки над углом', () => {
    for (const [up, down] of [['wall', 'fireplace'], ['shelves', 'corner']] as const) {
      for (const u of all(up)) for (const d of all(down)) if (side(u.b, d.b)) expect(u.b.y, `${up} ${u.c} над ${down} ${d.c}`).toBeLessThanOrEqual(top(d.b) - 0.01);
    }
  });

  test('ничего не сидит на ёлке и не заходит на окно', () => {
    for (const p of ['wall', 'shelves', 'light', 'window', 'smalls', 'fireplace', 'corner'] as const) {
      for (const { c, b } of all(p)) expect(overlap(b, tree), `${p} ${c} на ёлке`).toBe(0);
    }
    for (const p of ['wall', 'shelves', 'fireplace', 'corner'] as const) for (const { c, b } of all(p)) expect(overlap(b, winRect), `${p} ${c} на окне`).toBe(0);
    for (const { c, b } of all('light')) if (ITEM_FIT[c]!.mount === 'ceiling') expect(overlap(b, winRect), `свет ${c} на окне`).toBe(0);
  });

  test('места на стене не заходят друг на друга: стена, полки, свет; камин и угол рядом', () => {
    const pairs = [['wall', 'shelves'], ['wall', 'light'], ['shelves', 'light'], ['fireplace', 'corner'], ['wall', 'corner'], ['shelves', 'fireplace']] as const;
    for (const [a, b] of pairs) for (const x of all(a)) for (const y of all(b)) expect(overlap(x.b, y.b), `${a} ${x.c} и ${b} ${y.c}`).toBe(0);
  });

  test('диван и стол закрывают угол не больше 40 %, камин — не больше 25 %; маскот на свободном месте', () => {
    for (const front of ['sofa', 'table'] as const) {
      for (const f of all(front)) {
        for (const k of all('corner')) expect(overlap(f.b, k.b) / area(k.b), `${front} ${f.c} закрывает угол ${k.c}`).toBeLessThanOrEqual(0.4);
        for (const k of all('fireplace')) expect(overlap(f.b, k.b) / area(k.b), `${front} ${f.c} закрывает камин ${k.c}`).toBeLessThanOrEqual(0.25);
        expect(overlap(f.b, mascot) / area(mascot), `${front} ${f.c} и маскот`).toBeLessThanOrEqual(0.15);
      }
    }
    for (const a of all('sofa')) for (const b of all('table')) expect(overlap(a.b, b.b) / Math.min(area(a.b), area(b.b)), `диван ${a.c} и стол ${b.c}`).toBeLessThanOrEqual(0.15);
  });
});
