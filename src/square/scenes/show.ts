import { GROUPS } from '@/engine/types';
import { GROUP_STYLE, P, SHOP } from '../layout';
import { wait, type SceneKit } from './kit';
import type { ShowParts } from '../show';
import { tourScene, type TourStop } from './tour';

/** Подлёт камеры к домику и к лавке. */
const APPROACH_MS = 1500;

/**
 * Часовой показ (волна 2б): комнаты шести групп, лавка Круэллы с ассортиментом, облёт ёлки со свитками — те части и с теми
 * секундами, что заданы пультом (`showParts`). Не прерывается: события ждут в очереди режиссёра и играют после.
 * `speed` — только для проверок (ускоряет комнаты и лавку).
 */
export async function showScene(kit: SceneKit, stops: readonly TourStop[], parts: ShowParts, speed = 1): Promise<void> {
  const { scene, rig } = kit;
  if (parts.rooms) {
    for (const g of GROUPS) {
      const door = P(...GROUP_STYLE[g].door);
      rig.look(door.x, door.y - 120, 1.6, 2.4);
      await wait(scene, APPROACH_MS / speed);
      await kit.room(g, { ms: parts.roomMs / speed });
    }
  }
  if (parts.shop) {
    const counter = P(...SHOP.counter);
    rig.look(counter.x + 40, counter.y - 60, 1.7, 2.2);
    await wait(scene, APPROACH_MS / speed);
    await kit.shop(parts.shopMs / speed);
  }
  rig.wide(1.5);
  await wait(scene, 1000 / speed);
  if (parts.tour) await tourScene(kit, stops);
}
