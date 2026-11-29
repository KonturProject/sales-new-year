import { finaleOf } from '@/data/finale';
import { POSE } from '../art';
import { DEPTH, P, pts, TO_HOME, TO_TREE, TREE } from '../layout';
import { hasFrame, TEX } from '../textures';
import { saluteScene } from './commands';
import { say, tween, wait, type SceneKit } from './kit';

/**
 * Звезду надевает победитель (спека 4.5, 9): бежит к ёлке со звездой, подпрыгивает до макушки и надевает её; салют.
 * Ничья — прыгают вместе, звезду надевает первый. Победителя нет — звезда загорается сама.
 * Полная церемония (ночь, номинации) — отдельный план; это её главный момент.
 */
export async function finaleScene(kit: SceneKit, replay: boolean): Promise<void> {
  const { scene, rig, tree, weather } = kit;
  const { snapshot } = kit.latest();
  if (!snapshot.finale) return;
  if (replay) tree.takeStar();
  const winners = finaleOf(snapshot, snapshot.finale.cutoff).winners;
  const top = tree.starPoint;
  if (!winners.length) {
    rig.look(top.x, top.y + 200, 1.4, 2);
    await wait(scene, 800);
    await tree.putStar();
    weather.puff(top.x, top.y, 26, 180, 140, 'spark', [0.4, 1]);
    await wait(scene, 1500);
    rig.wide();
    return;
  }
  say(scene, P(TREE.cx, 0).x, 240, winners.length > 1 ? `Звезду надевают ${winners.join(' и ')}!` : `Звезду надевает ${winners[0]}!`, 3500);
  const runners = winners.map((g) => kit.mascots[g]);
  const first = runners[0]!;
  const stand = { x: P(TREE.cx, 0).x, y: TREE.standY * 2 };
  // звезда в руках у первого
  const star = hasFrame(scene, TEX.things, 'star') ? scene.add.image(first.x, first.y - 150, TEX.things, 'star').setDepth(DEPTH.fx).setScale(0.45) : null;
  rig.follow(first, 1.5);
  await Promise.all(runners.map((m, i) => {
    const t = m.own();
    const onMove = () => star && m === first && star.setPosition(m.x + 30, m.y - m.lift - 170);
    const tick = scene.time.addEvent({ delay: 16, loop: true, callback: onMove });
    return m.go([...pts(TO_TREE).slice(-1), { x: stand.x + (i - (runners.length - 1) / 2) * 120, y: stand.y }], 520, t).then(() => tick.remove());
  }));
  await wait(scene, 300);
  // прыжок до макушки: камера следит, звезда на месте — вспышка
  rig.follow(first, 1.1, 2.4);
  const peak = first.y - top.y - 60;
  first.depthOverride = DEPTH.tint - 10;
  for (const m of runners) { m.pose(POSE.reach); m.sprite.setScale(0.75 * 1.08, 0.75 * 0.86); }
  await wait(scene, 160);
  for (const m of runners) m.sprite.setScale(0.75);
  weather.puff(first.x, first.y, 20, 140, 50);
  const others = runners.slice(1).map((m) => tween(scene, { targets: m, lift: peak * 0.4, duration: 600, yoyo: true, ease: 'Quad.out', onUpdate: () => m.sync() }));
  await tween(scene, {
    targets: first, lift: peak, duration: 1100, ease: 'Cubic.out',
    onUpdate: () => { first.sync(); star?.setPosition(first.x + 10, first.y - first.lift - 200); },
  });
  star?.destroy();
  await tree.putStar();
  weather.puff(top.x, top.y, 30, 200, 160, 'spark', [0.4, 1]);
  rig.look(top.x, top.y + 240, 1.3, 2.4);
  await wait(scene, 500);
  await tween(scene, { targets: first, lift: 0, duration: 900, ease: 'Bounce.out', onUpdate: () => first.sync() });
  await Promise.all(others);
  first.depthOverride = null;
  for (const m of runners) { const t = m.own(); void m.hop(60, t, 2); }
  await saluteScene(kit);
  for (const m of runners) {
    const t = m.own();
    void m.go([...pts(TO_HOME[m.group]), m.home], 470, t).then(() => { if (m.owns(t)) m.idle(); });
  }
  await wait(scene, 1200);
}
