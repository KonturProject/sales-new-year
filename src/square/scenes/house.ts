import type { RoomPlace } from '@/engine/catalog';
import type { Purchase } from '@/engine/purchase';
import { GROUP_STYLE, P } from '../layout';
import type { Planned } from '../queue';
import { wait, type SceneKit } from './kit';

/**
 * Вещь комнаты (волна 2б): камера наезжает на домик группы, комната проявляется поверх площади, новая вещь «выпрыгивает»
 * на своё место, маскот внутри радуется. Полностью — 7 с, коротко — 3,5 с, сразу — без комнаты.
 */
export async function houseScene(kit: SceneKit, p: Purchase, place: RoomPlace, mode: Planned['mode']): Promise<void> {
  if (mode === 'instant') return;
  const { scene, rig, weather } = kit;
  const door = P(...GROUP_STYLE[p.group].door);
  rig.look(door.x, door.y - 120, 1.7, 2.6);
  await wait(scene, mode === 'full' ? 1500 : 700);
  weather.puff(door.x, door.y - 40, 10, 80, 50, 'spark', [0.3, 0.6]);
  await kit.room(p.group, { ms: mode === 'full' ? 4600 : 2000, pop: place });
  rig.wide();
  await wait(scene, 400);
}
