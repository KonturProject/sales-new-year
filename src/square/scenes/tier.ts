import { slotsOfTier } from '@/engine/catalog';
import { GROUPS } from '@/engine/types';
import { wait, type SceneKit } from './kit';

/** Ярус заполнен: по ярусу пробегают искры, все маскоты прыгают (8 с). Звезду надевают в финале. */
export async function tierScene(kit: SceneKit, tier: number): Promise<void> {
  const { scene, rig, tree, weather } = kit;
  const row = slotsOfTier(tier as 1).map((n) => tree.slot(n));
  const mid = row[Math.floor(row.length / 2)]!;
  rig.look(mid.x, mid.y + 60, 1.5, 2.2);
  await wait(scene, 800);
  for (const [i, p] of row.entries()) scene.time.delayedCall(i * 70, () => weather.puff(p.x, p.y + 20, 6, 60, 50, 'spark', [0.3, 0.8]));
  await wait(scene, 400 + row.length * 70);
  rig.wide(1.8);
  for (const g of GROUPS) {
    const m = kit.mascots[g];
    if (!m.atHome) continue;
    const t = m.own();
    void m.hop(52, t, 2).then(() => { if (m.owns(t)) m.idle(); });
  }
  await wait(scene, 2600);
}
