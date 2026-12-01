import * as Phaser from 'phaser';
import { itemByCode } from '@/engine/catalog';
import type { Purchase } from '@/engine/purchase';
import type { Hung } from '@/engine/tree';
import { POSE } from '../art';
import { giftSpots, GIFTS_SHOWN, HEAP_SPOT } from '../gifts';
import { DEPTH, P, pts, SHOP, TO_HOME, TO_SHOP, TO_TREE, TOY_SIZE, type Pt } from '../layout';
import type { Mascot, Token } from '../Mascot';
import type { Planned } from '../queue';
import { hasFrame, TEX } from '../textures';
import { houseScene } from './house';
import { shopDialog } from '../dialog';
import { bubble, namePlate, say, tween, wait, type SceneKit } from './kit';

type Mode = Planned['mode'];

/** Покупка: игрушка на ёлку, подарок под ёлку или вещь домика. */
export async function purchaseScene(kit: SceneKit, purchase: Purchase, slot: number | null, mode: Mode): Promise<void> {
  const item = itemByCode(purchase.item);
  if (!item) return;
  kit.markSeen(purchase.id);
  if (purchase.shop === 'tree' && slot !== null) {
    const h: Hung = { purchaseId: purchase.id, slot, item: purchase.item, group: purchase.group, employeeId: purchase.employeeId };
    const day = item.kind === 'day';
    if (day && mode !== 'full') kit.showcase.take();
    if (mode === 'instant') return instantToy(kit, h);
    if (mode === 'short') return shortToy(kit, h);
    return fullToy(kit, h, item.price, day);
  }
  if (purchase.shop === 'tree' || purchase.shop === 'gift') return giftScene(kit, purchase, item.price, mode);
  return houseScene(kit, purchase, item.place!, mode);
}

const employeeName = (kit: SceneKit, id: string | null) => (id ? kit.latest().snapshot.staff.find((e) => e.id === id)?.shortName ?? null : null);

function instantToy(kit: SceneKit, h: Hung): void {
  kit.tree.place(h, true);
  const s = kit.tree.slot(h.slot);
  kit.weather.puff(s.x, s.y + 20, 8, 70, 60, 'spark', [0.3, 0.7]);
}

/** Коротко: маскот уже у ёлки, прыжок, игрушка на ветке, домой без пробежки (5 с). */
async function shortToy(kit: SceneKit, h: Hung): Promise<void> {
  const m = kit.mascots[h.group];
  const t = m.own();
  const stand = kit.tree.standFor(h.slot);
  const s = kit.tree.slot(h.slot);
  kit.weather.puff(m.x, m.y - 40, 10, 60, 40);
  Object.assign(m, { x: stand.x, y: stand.y });
  m.idle();
  m.sync();
  kit.weather.puff(stand.x, stand.y - 40, 12, 80, 50);
  kit.rig.look(stand.x, (stand.y + s.y) / 2, 1.6, 2.6);
  await wait(kit.scene, 600);
  await jumpAndHang(kit, m, t, h, null);
  await wait(kit.scene, 900);
  kit.weather.puff(m.x, m.y - 40, 12, 80, 50);
  m.reset();
}

/** Полностью: домик → лавка → коробка → ёлка → прыжок → бант и имя → домой (15–18 с). */
async function fullToy(kit: SceneKit, h: Hung, price: number, day = false): Promise<void> {
  const { scene, rig, weather } = kit;
  const m = kit.mascots[h.group];
  const t = m.own();
  rig.look(m.x, m.y - 150, 1.8, 2.6);
  await wait(scene, 900);
  await m.hop(54, t);
  await shopVisit(kit, m, t, price, h.purchaseId);
  if (!m.owns(t)) return;
  if (day) await dayFanfare(kit, h.group);
  // к ёлке с коробкой
  rig.follow(m, 1.7);
  const stand = kit.tree.standFor(h.slot);
  await m.go([...pts(TO_TREE), { x: stand.x - 36, y: stand.y }, stand], 510, t);
  m.face(1);
  const s = kit.tree.slot(h.slot);
  rig.look(stand.x, (stand.y + s.y) / 2 - 40, Phaser.Math.Clamp(1560 / (stand.y - s.y + 380), 1.2, 2), 2.2);
  await wait(scene, 420);
  // коробка раскрывается: игрушка взлетает над маскотом
  const box = m.carry;
  m.carry = null;
  m.idle();
  if (box) {
    box.setPosition(m.x + 4, m.y - 86);
    weather.puff(box.x, box.y, 12, 100, 90, 'spark');
    scene.tweens.add({ targets: box, scale: 0.05, alpha: 0, duration: 240, onComplete: () => box.destroy() });
  }
  await jumpAndHang(kit, m, t, h, { x: m.x, y: m.y - 230 });
  await wait(scene, 300);
  await m.hop(48, t, 2);
  await wait(scene, 400);
  rig.wide();
  goHome(m, t, [...pts(TO_HOME[h.group]), m.home]);
  await wait(scene, 1400);
}

/** Прилавок: маскот делится хорошей новостью, Валя-Круэлла радуется и подпрыгивает, монетки летят, коробка в руки. */
async function shopVisit(kit: SceneKit, m: Mascot, t: Token, price: number, seed: number, art = 'gift-m'): Promise<void> {
  const { scene, rig, weather, lead } = kit;
  rig.follow(m, 1.75);
  await m.go(pts(TO_SHOP[m.group]), 545, t);
  if (!m.owns(t)) return;
  m.face(1);
  m.pose(POSE.joy);
  const c = P(...SHOP.counter);
  rig.look(c.x, c.y + 20, 2, 2.6);
  // разговор: реплики по номеру покупки — на всех экранах одинаковые
  const talk = shopDialog(seed);
  // гость левее, хозяйка правее и после гостя: пузыри не наезжают друг на друга
  bubble(scene, m.x - 40, m.y - 250, talk.guest, 1300);
  await wait(scene, 1500);
  if (!m.owns(t)) return;
  const host = P(...SHOP.lead);
  lead.pose('wave');
  bubble(scene, host.x + 30, host.y - 236, talk.host, 1900);
  await lead.joy();
  lead.pose('wave');
  await wait(scene, 700);
  for (let i = 0; i < Math.min(6, price); i++) {
    const coin = scene.add.image(m.x, m.y - 130, 'coin').setScale(0.85).setDepth(DEPTH.fx);
    scene.tweens.add({ targets: coin, x: c.x, y: { value: c.y - 10, ease: 'Back.in' }, scale: 0.45, duration: 520, delay: i * 110, onComplete: () => coin.destroy() });
  }
  kit.houses[m.group].addCoins(-price);
  await wait(scene, 560 + Math.min(6, price) * 110);
  lead.pose('give');
  weather.puff(c.x, c.y - 24, 9, 80, 80, 'spark');
  const box = hasFrame(scene, TEX.things, art)
    ? scene.add.image(c.x, c.y, TEX.things, art).setDepth(DEPTH.fx)
    : scene.add.image(c.x, c.y, 'coin').setDepth(DEPTH.fx);
  const size = 66 / box.frame.height;
  box.setScale(size * 0.3);
  await tween(scene, { targets: box, x: m.x + 36, y: m.y - 84, scale: size, duration: 480, ease: 'Back.out' });
  m.carry = box;
  m.pose(POSE.box);
  m.sync();
  void lead.joy();
  await wait(scene, 380);
}

/** Прыжок к месту и игрушка на ветке; `from` — откуда игрушка взлетает (null — сразу в руках). */
async function jumpAndHang(kit: SceneKit, m: Mascot, t: Token, h: Hung, from: Pt | null): Promise<void> {
  const { scene, tree, weather, rig } = kit;
  const s = tree.slot(h.slot);
  const art = itemByCode(h.item)?.art ?? '';
  const toy = hasFrame(scene, TEX.toys, art) ? scene.add.image(from?.x ?? m.x, from?.y ?? m.y - 200, TEX.toys, art).setOrigin(0.5, 0.06).setDepth(DEPTH.fx) : null;
  const k = toy ? TOY_SIZE / toy.frame.height : 1;
  if (toy) {
    toy.setScale(k * 0.3);
    await tween(scene, { targets: toy, scale: k * 1.5, duration: 420, ease: 'Back.out' });
  }
  await wait(scene, 240);
  if (!m.owns(t)) { toy?.destroy(); tree.place(h, false); return; }
  m.sprite.setScale(0.75 * 1.08, 0.75 * 0.86);
  await wait(scene, 130);
  m.sprite.setScale(0.75);
  weather.puff(m.x, m.y, 12, 100, 34);
  m.pose(POSE.reach);
  m.depthOverride = DEPTH.tint - 10;
  m.face(s.x >= m.x ? 1 : -1);
  const sx = m.x;
  const reach = 195;
  const peak = Math.max(70, m.y - s.y - reach);
  const o = { t: 0 };
  await tween(scene, {
    targets: o, t: 1, duration: 380 + peak * 0.65, ease: 'Cubic.out',
    onUpdate: () => {
      m.lift = peak * o.t;
      m.x = sx + (s.x - sx) * 0.86 * o.t;
      m.sync();
      toy?.setPosition(m.x + (s.x >= sx ? 22 : -22), m.y - m.lift - reach - 12).setScale(k);
    },
  });
  toy?.destroy();
  tree.place(h, true);
  weather.puff(s.x, s.y, 14, 100, 24);
  weather.puff(s.x, s.y + 34, 9, 90, 90, 'spark', [0.3, 0.8]);
  rig.look(s.x, s.y + 70, 2, 3.4);
  const who = employeeName(kit, h.employeeId);
  if (who) namePlate(scene, s.x, s.y, who);
  await wait(scene, 260);
  const back = m.x;
  const stand = tree.standFor(h.slot);
  const o2 = { t: 0 };
  await tween(scene, { targets: o2, t: 1, duration: 300 + peak * 0.4, ease: 'Quad.in', onUpdate: () => { m.lift = peak * (1 - o2.t); m.x = back + (stand.x - back) * o2.t; m.sync(); } });
  m.depthOverride = null;
  m.lift = 0;
  m.sync();
  weather.puff(m.x, m.y, 16, 130, 46);
  scene.cameras.main.shake(120, 0.0016);
  m.sprite.setScale(0.75 * 1.1, 0.75 * 0.84);
  scene.tweens.add({ targets: m.sprite, scaleX: 0.75, scaleY: 0.75, duration: 260, ease: 'Back.out' });
}

function goHome(m: Mascot, t: Token, path: Pt[]): void {
  void m.go(path, 470, t).then(() => { if (m.owns(t)) m.idle(); });
}

/** Подарок: то же, что игрушка, но коробка ставится под ёлку (10 с; коротко — сразу под ёлкой). */
async function giftScene(kit: SceneKit, p: Purchase, price: number, mode: Mode): Promise<void> {
  const { scene, rig, weather, tree } = kit;
  const count = tree.giftCount + 1;
  const spot = count <= GIFTS_SHOWN ? giftSpots(count).shown[count - 1]! : HEAP_SPOT;
  const art = itemByCode(p.item)?.art ?? 'gift-m';
  if (mode !== 'full') {
    weather.puff(spot.x, spot.y - 30, 10, 80, 60, 'spark');
    if (mode === 'short') { rig.look(spot.x, spot.y - 120, 1.6, 2.6); await wait(scene, 1600); }
    return;
  }
  const m = kit.mascots[p.group];
  const t = m.own();
  rig.look(m.x, m.y - 150, 1.8, 2.6);
  await wait(scene, 700);
  await shopVisit(kit, m, t, price, p.id, art);
  if (!m.owns(t)) return;
  rig.follow(m, 1.6);
  await m.go([...pts(TO_TREE), { x: spot.x - 70, y: spot.y + 20 }], 510, t);
  const box = m.carry;
  m.carry = null;
  m.idle();
  if (box) await tween(scene, { targets: box, x: spot.x, y: spot.y - 30, duration: 360, ease: 'Quad.in' });
  weather.puff(spot.x, spot.y - 10, 12, 90, 40);
  box?.destroy();
  await m.hop(46, t);
  rig.wide();
  goHome(m, t, [...pts(TO_HOME[p.group]), m.home]);
  await wait(scene, 1200);
}

/** Игрушка дня (волна 2а): Круэлла снимает её с витрины, группе — фанфары: конфетти и надпись. */
async function dayFanfare(kit: SceneKit, group: Hung['group']): Promise<void> {
  const { scene, weather, lead } = kit;
  kit.showcase.take();
  const c = P(...SHOP.counter);
  say(scene, c.x, c.y - 210, `Игрушка дня — ${group}!`, 2200);
  for (let i = 0; i < 3; i++) scene.time.delayedCall(i * 240, () => weather.puff(c.x + (i - 1) * 100, c.y - 120, 8, 120, 90, 'spark', [0.4, 0.9]));
  void lead.joy();
  await wait(scene, 1300);
}
