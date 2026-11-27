import type { GroupCode } from '@/engine/types';
import { CHIMNEYS, DEPTH, P } from '../layout';
import { hasFrame, TEX } from '../textures';
import { tween, wait, type SceneKit } from './kit';

/** Платёжка: снегирь прилетает к трубе домика и роняет монетку, число на табличке прирастает, маскот радуется (4 с). */
export async function paymentScene(kit: SceneKit, group: GroupCode): Promise<void> {
  const { scene, rig, weather } = kit;
  const chimney = P(...CHIMNEYS[group]);
  const m = kit.mascots[group];
  rig.look((chimney.x + m.x) / 2, (chimney.y + m.y) / 2 - 40, 1.5, 2.8);
  const fromLeft = chimney.x > P(836, 0).x;
  const start = { x: chimney.x + (fromLeft ? -520 : 520), y: chimney.y - 260 };
  const bird = hasFrame(scene, TEX.things, 'bird-1') ? scene.add.image(start.x, start.y, TEX.things, 'bird-1').setDepth(DEPTH.fx).setFlipX(!fromLeft) : null;
  if (bird) bird.setScale(70 / bird.frame.height);
  let flap = 0;
  const flapper = scene.time.addEvent({ delay: 140, loop: true, callback: () => { if (bird) bird.setFrame(++flap % 2 ? 'bird-2' : 'bird-1'); } });
  if (bird) await tween(scene, { targets: bird, x: chimney.x, y: chimney.y - 70, duration: 1300, ease: 'Sine.out' });
  else await wait(scene, 600);
  const coin = scene.add.image(chimney.x, chimney.y - 60, 'coin').setDepth(DEPTH.fx).setScale(0.8);
  await tween(scene, { targets: coin, y: chimney.y, scale: 0.4, duration: 420, ease: 'Quad.in' });
  coin.destroy();
  weather.puff(chimney.x, chimney.y - 10, 8, 50, 60, 'spark', [0.3, 0.7]);
  const facts = kit.latest().facts.groups[group];
  kit.houses[group].syncPlate(facts.balance.coins, facts.wallet.percent, true);
  // радуется дома; если маскот в пути (другая сцена ведёт его), не перехватываем
  if (m.atHome) {
    const t = m.own();
    void m.hop(46, t, 2).then(() => { if (m.owns(t)) m.idle(); });
  }
  if (bird) {
    flapper.remove();
    flapper.destroy();
    const fly = scene.time.addEvent({ delay: 140, loop: true, callback: () => bird.setFrame(++flap % 2 ? 'bird-2' : 'bird-1') });
    bird.setFlipX(fromLeft);
    await tween(scene, { targets: bird, x: start.x, y: start.y - 120, alpha: 0, duration: 1300, ease: 'Sine.in' });
    fly.destroy();
    bird.destroy();
  } else {
    flapper.destroy();
    await wait(scene, 1000);
  }
  rig.wide();
}
