import { GROUPS } from '@/engine/types';
import { wait, type SceneKit } from './kit';

/** Ярус заполнен: звезда на макушке вспыхивает и становится ярче, все маскоты прыгают (8 с). */
export async function tierScene(kit: SceneKit, tier: number): Promise<void> {
  const { scene, rig, tree, weather } = kit;
  const star = tree.starPoint;
  rig.look(star.x, star.y + 180, 1.5, 2.2);
  await wait(scene, 900);
  weather.puff(star.x, star.y, 22, 150, 110, 'spark', [0.4, 1]);
  await tree.raiseStar(tier);
  weather.puff(star.x, star.y, 14, 110, 80, 'spark', [0.3, 0.8]);
  rig.wide(1.8);
  for (const g of GROUPS) {
    const m = kit.mascots[g];
    if (!m.atHome) continue;
    const t = m.own();
    void m.hop(52, t, 2).then(() => { if (m.owns(t)) m.idle(); });
  }
  await wait(scene, 2600);
}
