import type { GroupCode } from '@/engine/types';
import { GRINCH_POSE, POSE } from '../art';
import { DEPTH, GROUP_STYLE, P, pts, TO_HOME } from '../layout';
import { say, tween, wait, type SceneKit } from './kit';

const GRINCH: GroupCode = 'СР3';
const SNEAK = GRINCH_POSE.sneak;

/** Кража (12 с): тишина — Гринч крадётся к ёлке, прыгает, игрушку в мешок, на её месте носок, домой хихикая. */
export async function stealScene(kit: SceneKit, purchaseId: number): Promise<void> {
  const { scene, rig, tree, weather } = kit;
  const h = kit.latest().facts.tree.hung.find((x) => x.purchaseId === purchaseId);
  const g = kit.mascots[GRINCH];
  const apply = () => { const st = kit.shownGrinch(); kit.showGrinch({ ...st, stolen: [...new Set([...st.stolen, purchaseId])] }); };
  if (!h) { apply(); return; }
  const t = g.own();
  rig.look(g.x, g.y - 150, 1.6, 2.2);
  say(scene, g.x, g.y - 330, 'Подозрительная тишина…', 2200);
  await wait(scene, 1500);
  rig.follow(g, 1.5);
  const stand = tree.standFor(h.slot);
  await g.go([...pts(TO_HOME[GRINCH]).reverse(), stand], 300, t, SNEAK);
  if (!g.owns(t)) { apply(); return; }
  const s = tree.slot(h.slot);
  rig.look(s.x, s.y + 40, 1.7, 2.4);
  await wait(scene, 400);
  g.pose(POSE.reach);
  g.depthOverride = DEPTH.tint - 10;
  const peak = Math.max(70, g.y - s.y - 190);
  await tween(scene, { targets: g, lift: peak, duration: 420, ease: 'Cubic.out', onUpdate: () => g.sync() });
  weather.puff(s.x, s.y, 12, 90, 30);
  apply();
  await tween(scene, { targets: g, lift: 0, duration: 360, ease: 'Quad.in', onUpdate: () => g.sync() });
  g.depthOverride = null;
  g.pose(GRINCH_POSE.sack);
  say(scene, s.x, s.y - 40, 'Гринч стащил игрушку! Вернёт первая платёжка', 2600);
  await wait(scene, 900);
  rig.wide();
  void g.go([...pts(TO_HOME[GRINCH]), g.home], 420, t, SNEAK).then(() => { if (g.owns(t)) g.pose(GRINCH_POSE.giggle); });
  await wait(scene, 2200);
}

/** Гирлянда (10 с): Гринч крадётся к рубильнику, крутит его — гирлянда яруса гаснет. */
export async function garlandOffScene(kit: SceneKit, tier: number): Promise<void> {
  const { scene, rig, tree } = kit;
  const g = kit.mascots[GRINCH];
  const t = g.own();
  const stand = tree.leverStand;
  rig.look(stand.x - 100, stand.y - 220, 1.3, 2);
  await g.go([...pts(TO_HOME[GRINCH]).reverse(), stand], 320, t, SNEAK);
  g.face(1);
  g.pose(GRINCH_POSE.crank);
  await tree.pullLever();
  kit.showGrinch({ ...kit.shownGrinch(), garlandOff: tier });
  g.pose(GRINCH_POSE.giggle);
  say(scene, stand.x, stand.y - 330, 'Гринч погасил гирлянду!', 2400);
  await wait(scene, 1600);
  rig.wide();
  void g.go([...pts(TO_HOME[GRINCH]), g.home], 420, t, SNEAK).then(() => { if (g.owns(t)) g.idle(); });
  await wait(scene, 1800);
}

/**
 * Возврат (12–15 с): маскот группы, чья платёжка разбудила площадь, догоняет Гринча и закидывает снежками — игрушки и
 * свет на месте. Платёжка СР3 или «Вернуть всё» — Гринч возвращает сам, со вздохом. После 18:00 — без сцены.
 */
export async function returnScene(kit: SceneKit, hero: GroupCode | null): Promise<void> {
  const { scene, rig, weather } = kit;
  const done = () => kit.showGrinch({ ...kit.shownGrinch(), stolen: [], garlandOff: null, pranks: 0 });
  if (!hero && kit.now().slice(11, 16) >= '18:00') { done(); return; }
  const g = kit.mascots[GRINCH];
  const tg = g.own();
  g.reset();
  if (!hero || hero === GRINCH) {
    rig.look(g.x, g.y - 160, 1.6, 2.2);
    g.pose(GRINCH_POSE.sorry);
    say(scene, g.x, g.y - 330, hero ? 'Платёжка СР3! Гринч вздыхает и всё возвращает' : 'Гринч вздыхает и всё возвращает', 2600);
    await wait(scene, 1400);
    done();
    const s = kit.tree.slot(1);
    weather.puff(s.x, s.y - 200, 20, 260, 160, 'spark', [0.3, 0.8]);
    await wait(scene, 1600);
    if (g.owns(tg)) g.idle();
    rig.wide();
    await wait(scene, 800);
    return;
  }
  const m = kit.mascots[hero];
  const t = m.own();
  say(scene, P(836, 0).x, 230, `Платёжка ${hero} спасла праздник!`, 3200);
  rig.follow(m, 1.4);
  const near = { x: g.x + (m.x < g.x ? -170 : 170), y: g.y + 20 };
  await m.go([near], 640, t);
  m.face(g.x - m.x);
  rig.look((m.x + g.x) / 2, g.y - 160, 1.6, 2.4);
  g.pose(GRINCH_POSE.sorry);
  for (let i = 0; i < 4; i++) {
    m.pose(POSE.reach);
    const ball = scene.add.image(m.x, m.y - 120, 'flake').setDepth(DEPTH.fx).setScale(1.2);
    await tween(scene, { targets: ball, x: g.x + (Math.random() - 0.5) * 40, y: g.y - 90 - Math.random() * 60, duration: 300, ease: 'Sine.in' });
    weather.puff(ball.x, ball.y, 8, 60, 40);
    ball.destroy();
    m.pose(POSE.stand);
    await wait(scene, 120);
  }
  done();
  const s = kit.tree.slot(1);
  weather.puff(s.x, s.y - 200, 20, 260, 160, 'spark', [0.3, 0.8]);
  await m.hop(54, t, 2);
  rig.wide();
  void m.go([...pts(TO_HOME[hero]).slice(-1), m.home], 470, t).then(() => { if (m.owns(t)) m.idle(); });
  if (g.owns(tg)) g.idle();
  await wait(scene, 1800);
}

/** Снежок в домик (5 с, команда админа): снежок прилетает в дверь группы, маскот подпрыгивает от неожиданности. */
export async function snowballScene(kit: SceneKit, group: GroupCode | null): Promise<void> {
  if (!group) return;
  const { scene, rig, weather } = kit;
  const door = P(...GROUP_STYLE[group].door);
  rig.look(door.x, door.y - 60, 1.7, 2.6);
  await wait(scene, 700);
  const from = { x: door.x + (door.x < P(836, 0).x ? 700 : -700), y: door.y - 420 };
  const ball = scene.add.image(from.x, from.y, 'flake').setDepth(DEPTH.fx).setScale(1.6);
  scene.tweens.add({ targets: ball, x: door.x, duration: 900, ease: 'Linear' });
  await tween(scene, { targets: ball, y: door.y - 40, duration: 900, ease: 'Quad.in' });
  ball.destroy();
  weather.puff(door.x, door.y - 40, 22, 120, 70);
  const m = kit.mascots[group];
  const t = m.own();
  await m.hop(60, t);
  if (m.owns(t)) m.idle();
  await wait(scene, 1400);
  rig.wide();
  await wait(scene, 800);
}
