import type { HousePlace } from '@/engine/catalog';
import type { Purchase } from '@/engine/purchase';
import { POSE } from '../art';
import { DEPTH, HOUSE_ANCHORS, P } from '../layout';
import type { Planned } from '../queue';
import { hasFrame, TEX } from '../textures';
import { tween, wait, type SceneKit } from './kit';

const ATTIC: readonly HousePlace[] = ['door', 'window', 'eave', 'roof', 'porch'];

/**
 * Вещь домика (спека 6.2, 8 с). Чердак: коробка падает с крыши в руки маскоту, вещь взлетает и встаёт на место (карниз —
 * лампочки загораются). Подвал: маскот копает у места, вещь вырастает из сугроба. Коротко — вещь появляется с искрами.
 */
export async function houseScene(kit: SceneKit, p: Purchase, place: HousePlace, mode: Planned['mode']): Promise<void> {
  const house = kit.houses[p.group];
  if (mode === 'instant') { house.put(place, p.id, p.item); return; }
  const { scene, rig, weather } = kit;
  const spot = house.spot(place);
  const m = kit.mascots[p.group];
  const t = m.own();
  if (mode === 'short') {
    rig.look(spot.x, spot.y - 120, 1.7, 2.6);
    await wait(scene, 500);
    const box = house.put(place, p.id, p.item);
    if (box) { box.setAlpha(0); await tween(scene, { targets: box, alpha: 1, duration: 500 }); }
    weather.puff(spot.x, spot.y - 30, 10, 90, 60, 'spark', [0.3, 0.7]);
    await wait(scene, 1500);
    return;
  }
  rig.look((m.x + spot.x) / 2, Math.min(m.y, spot.y) - 140, 1.75, 2.4);
  await wait(scene, 1000);
  if (ATTIC.includes(place)) {
    // чердак: коробка с крыши
    const roof = P(HOUSE_ANCHORS[p.group].roof.x, HOUSE_ANCHORS[p.group].roof.y);
    m.pose(POSE.joy);
    weather.puff(roof.x, roof.y, 18, 90, 46);
    const art = hasFrame(scene, TEX.things, 'gift-m') ? 'gift-m' : null;
    if (art) {
      const box = scene.add.image(roof.x, roof.y, TEX.things, art).setDepth(DEPTH.fx).setScale(0.25);
      scene.tweens.add({ targets: box, x: m.x, angle: 360, duration: 760 });
      await tween(scene, { targets: box, y: m.y - 140, scale: 0.8, duration: 760, ease: 'Bounce.out' });
      await wait(scene, 220);
      weather.puff(box.x, box.y, 12, 100, 90, 'spark');
      box.destroy();
    }
    const thing = house.put(place, p.id, p.item);
    if (thing && place !== 'eave') {
      const to = { x: thing.x, y: thing.y };
      thing.setPosition(m.x, m.y - 150).setScale(0.3).setDepth(DEPTH.fx);
      await tween(scene, { targets: thing, y: m.y - 300, scale: 1.7, duration: 420, ease: 'Back.out' });
      await wait(scene, 380);
      await tween(scene, { targets: thing, x: to.x, y: to.y, scale: 1, duration: 640, ease: 'Cubic.inOut' });
      thing.setDepth(to.y - 120);
      weather.puff(to.x, to.y - 20, 8, 70, 50, 'spark', [0.3, 0.7]);
    } else if (thing) {
      // карниз: огоньки загораются, по краю крыши бегут искры
      thing.setAlpha(0);
      const line = HOUSE_ANCHORS[p.group].eave.map(([x, y]) => P(x, y));
      line.forEach((pt, i) => scene.time.delayedCall(i * 160, () => weather.puff(pt.x, pt.y, 6, 60, 30, 'spark', [0.3, 0.6])));
      await tween(scene, { targets: thing, alpha: 1, duration: 300 + line.length * 160 });
    }
  } else {
    // подвал: маскот копает у места, вещь вырастает из снега
    const side = spot.x > m.x ? -1 : 1;
    const back = { x: m.x, y: m.y };
    await m.go([{ x: spot.x + side * 90, y: spot.y + 6 }], 380, t);
    m.idle();
    m.face(-side);
    for (let i = 0; i < 3 && m.owns(t); i++) {
      weather.puff(spot.x, spot.y - 6, 10, 90, 40);
      m.sprite.setScale(0.75 * 1.06, 0.75 * 0.9);
      await wait(scene, 140);
      m.sprite.setScale(0.75);
      await wait(scene, 220);
    }
    const thing = house.put(place, p.id, p.item);
    weather.puff(spot.x, spot.y, 26, 170, 90);
    if (thing) {
      thing.setScale(1, 0);
      await tween(scene, { targets: thing, scaleY: 1.2, duration: 260, ease: 'Back.out' });
      await tween(scene, { targets: thing, scaleY: 1, duration: 320, ease: 'Bounce.out' });
    }
    await m.hop(46, t);
    await m.go([back], 380, t);
  }
  await m.hop(46, t);
  if (m.owns(t)) m.idle();
  await wait(scene, 700);
  rig.wide();
  await wait(scene, 600);
}
