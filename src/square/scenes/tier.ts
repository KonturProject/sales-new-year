import { GROUPS } from '@/engine/types';
import { wait, type SceneKit } from './kit';

/** Ярус заполнен: звезда поднимается на ступень подъёмника, все маскоты прыгают (8 с). */
export async function tierScene(kit: SceneKit, tier: number): Promise<void> {
  const { scene, rig, tree, weather } = kit;
  const star = tree.starPoint;
  rig.look(star.x - 200, star.y - 60, 1.35, 2.2);
  await wait(scene, 900);
  await tree.raiseStar(tier);
  const top = tree.starPoint;
  weather.puff(top.x, top.y, 18, 120, 90, 'spark', [0.4, 0.9]);
  rig.wide(1.8);
  for (const g of GROUPS) {
    const m = kit.mascots[g];
    if (!m.atHome) continue;
    const t = m.own();
    void m.hop(52, t, 2).then(() => { if (m.owns(t)) m.idle(); });
  }
  await wait(scene, 2600);
}
