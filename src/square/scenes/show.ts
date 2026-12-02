import { GROUPS } from '@/engine/types';
import { GROUP_STYLE, P, SHOP } from '../layout';
import { wait, type SceneKit } from './kit';
import { tourScene, type TourStop } from './tour';

/** Минута на комнату и на лавку: подлёт камеры ~1,5 с + сама комната или панель. */
const APPROACH_MS = 1500;
const ROOM_MS = 58_000;
const SHOP_MS = 58_000;

/**
 * Часовой показ (волна 2б): комнаты шести групп по минуте, лавка Круэллы с ассортиментом, облёт ёлки со свитками.
 * Не прерывается: события ждут в очереди режиссёра и играют после. `speed` — только для проверок (ускоряет минуты).
 */
export async function showScene(kit: SceneKit, stops: readonly TourStop[], speed = 1): Promise<void> {
  const { scene, rig } = kit;
  for (const g of GROUPS) {
    const door = P(...GROUP_STYLE[g].door);
    rig.look(door.x, door.y - 120, 1.6, 2.4);
    await wait(scene, APPROACH_MS / speed);
    await kit.room(g, { ms: ROOM_MS / speed });
  }
  const counter = P(...SHOP.counter);
  rig.look(counter.x + 40, counter.y - 60, 1.7, 2.2);
  await wait(scene, APPROACH_MS / speed);
  await kit.shop(SHOP_MS / speed);
  rig.wide(1.5);
  await wait(scene, 1000 / speed);
  await tourScene(kit, stops);
}
