import type { RoomPlace } from '@/engine/catalog';
import type { Purchase } from '@/engine/purchase';
import { GROUP_STYLE, P } from '../layout';
import type { Planned } from '../queue';
import { wait, type SceneKit } from './kit';

/**
 * Вещь комнаты (волна 2б). Снаружи вещей больше нет: пока сцены в комнате нет (Task 7), маскот радуется у своей двери.
 */
export async function houseScene(kit: SceneKit, p: Purchase, _place: RoomPlace, mode: Planned['mode']): Promise<void> {
  if (mode === 'instant') return;
  const { scene, rig, weather } = kit;
  const m = kit.mascots[p.group];
  const t = m.own();
  const door = P(...GROUP_STYLE[p.group].door);
  rig.look(door.x, door.y - 120, 1.6, 2.4);
  await wait(scene, 700);
  weather.puff(door.x, door.y - 40, 12, 90, 60, 'spark', [0.3, 0.7]);
  await m.hop(46, t);
  if (m.owns(t)) m.idle();
  await wait(scene, mode === 'short' ? 400 : 900);
  rig.wide();
}
