import type { GroupCode } from '@/engine/types';
import { pts, TO_HOME, TO_TREE } from '../layout';
import { wait, type SceneKit } from './kit';

/** Гирлянда недели (12 с): победитель бежит к рубильнику у подъёмника, дёргает — лампочки яруса бегут; ничья — вдвоём. */
export async function weekScene(kit: SceneKit, n: number, winners: readonly GroupCode[]): Promise<void> {
  const { scene, rig, tree, weather } = kit;
  const runners = winners.map((g) => kit.mascots[g]);
  const stand = tree.leverStand;
  rig.look(stand.x - 120, stand.y - 260, 1.25, 2);
  await Promise.all(runners.map((m, i) => {
    const t = m.own();
    return m.go([...pts(TO_TREE).slice(-1), { x: stand.x - i * 90, y: stand.y + i * 30 }], 620, t).then(() => { if (m.owns(t)) m.face(1); });
  }));
  await wait(scene, 300);
  const first = runners[0];
  if (first) first.pose(6);
  await tree.pullLever();
  weather.puff(stand.x + 60, stand.y - 80, 10, 80, 60, 'spark', [0.3, 0.7]);
  tree.lightGarland(n, winners);
  const s = tree.slot(1);
  rig.look(s.x + 120, s.y - 120 - n * 70, 1.2, 1.8);
  await wait(scene, 2600);
  for (const m of runners) {
    const t = m.own();
    void m.hop(54, t, 2).then(() => { if (m.owns(t)) void m.go([...pts(TO_HOME[m.group]), m.home], 470, t).then(() => { if (m.owns(t)) m.idle(); }); });
  }
  await wait(scene, 1500);
  rig.wide();
  await wait(scene, 1500);
}
