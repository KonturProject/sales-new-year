import { describe, expect, test } from 'vitest';
import { CATALOG, type RoomPlace } from '@/engine/catalog';
import { ITEM_FIT, type Mount } from './layout';
import { THING_SIZE } from './thingSize';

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
