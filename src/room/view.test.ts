import { describe, expect, test } from 'vitest';
import { buildFacts } from '@/data/facts';
import { emptySnapshot } from '@/data/testkit';
import { buy, thing } from '@/engine/testkit';
import { ROOM_ART } from '@/square/art';
import { ROOM_SCENE } from './layout';
import { roomView, roomViewFor, roomViewShown } from './view';

describe('roomViewShown: комната на ТВ без покупок, чья сцена ещё в очереди', () => {
  test('ждущие вещь, перекраска и игрушка не видны; без очереди — видны', () => {
    const s = emptySnapshot(1, { purchases: [
      thing(1, 'СР9', 314, { color: 0 }), thing(2, 'СР9', 314, { color: 3 }), buy(3, 'СР9', 1, 5), thing(4, 'СР9', 220, { color: 1 }),
    ] });
    const f = buildFacts(s, '2026-12-10');
    const hidden = roomViewShown(s.purchases, f, 'СР9', new Set([2, 3, 4]));
    expect(hidden.things.map((t) => t.art)).toEqual(['assets/room/thing-314-0.webp']);
    expect(hidden.toys).toEqual([]);
    expect(hidden.filled).toBe(1);
    const all = roomViewShown(s.purchases, f, 'СР9', new Set());
    expect(all.things.map((t) => t.art)).toEqual(['assets/room/thing-220-1.webp', 'assets/room/thing-314-3.webp']);
    expect(all.toys).toEqual([{ art: 'toy-01', slot: 5 }]);
  });
});

describe('roomView: комната группы', () => {
  test('empty room shows background and the common tree', () => {
    const v = roomView('СР3', {}, []);
    expect(v).toMatchObject({ group: 'СР3', bg: ROOM_ART['СР3'], things: [], toys: [], filled: 0, highlight: null });
  });

  test("room tree shows only the group's toys at their slots", () => {
    const s = emptySnapshot(1, { purchases: [buy(1, 'СР1', 1, 3), buy(2, 'СР2', 2, 7), buy(3, 'СР1', 4, 15), thing(4, 'СР1', 101, { shop: 'gift' })] });
    const v = roomViewFor(buildFacts(s, '2026-12-10'), 'СР1');
    expect(v.toys).toEqual([{ art: 'toy-01', slot: 3 }, { art: 'toy-04', slot: 15 }]);
  });

  test('try-on replaces the place and highlights it', () => {
    const house = { sofa: { purchaseId: 1, item: 314, color: 0 } };
    const v = roomView('СР1', house, [], { place: 'sofa', item: 315, color: 2 });
    expect(v.things.map((t) => [t.place, t.art])).toEqual([['sofa', 'assets/room/thing-315-2.webp']]);
    expect(v.highlight).toBe('sofa');
    expect(v.filled).toBe(1);
    expect(roomView('СР1', {}, [], { place: 'rug', item: 220, color: 0 }).filled).toBe(0);
  });

  test('порядок по глубине: ковёр первым, свет за мебелью, ближняя к зрителю вещь — последней', () => {
    const house = {
      table: { purchaseId: 1, item: 324, color: 1 }, rug: { purchaseId: 2, item: 220, color: 0 },
      sofa: { purchaseId: 3, item: 314, color: 4 }, light: { purchaseId: 4, item: 207, color: 2 },
    };
    const v = roomView('СР2', house, []);
    expect(v.things.map((t) => t.place)).toEqual(['rug', 'light', 'table', 'sofa']);
    expect(v.things.find((t) => t.place === 'table')!.art).toBe('assets/room/thing-324-1.webp');
    expect(v.things.find((t) => t.place === 'rug')!.flat).toBe(true);
    expect(v.things.find((t) => t.place === 'sofa')!.shadow).toBe(true);
    expect(v.filled).toBe(4);
  });

  test('подоконник: свечи стоят на светлой кромке слева, мелочь — справа от них; без свечей мелочь посередине окна', () => {
    const w = ROOM_SCENE['СР1'].window;
    const v = roomView('СР1', { window: { purchaseId: 1, item: 205, color: 0 }, smalls: { purchaseId: 2, item: 224, color: 0 } }, []);
    const candles = v.things.find((t) => t.place === 'window')!.box;
    const globe = v.things.find((t) => t.place === 'smalls')!.box;
    expect(candles.y).toBeCloseTo(w.sill, 6);
    expect(globe.y).toBeCloseTo(w.sill, 6);
    expect(globe.x - globe.w / 2).toBeGreaterThan(candles.x + candles.w / 2);
    const alone = roomView('СР1', { smalls: { purchaseId: 2, item: 224, color: 0 } }, []).things[0]!.box;
    expect(alone.x).toBeCloseTo((w.x0 + w.x1) / 2, 6);
  });

  test('ёлка и маскот — свои рамки комнаты; тёплый свет у ёлки и у камина, когда он стоит', () => {
    const v = roomView('СР5', {}, []);
    expect(v.tree.y).toBeGreaterThan(ROOM_SCENE['СР5'].floor);
    expect(v.mascot.h).toBeGreaterThan(0);
    expect(v.glows).toHaveLength(1);
    expect(roomView('СР5', { fireplace: { purchaseId: 1, item: 312, color: 0 } }, []).glows).toHaveLength(2);
  });
});
