import * as Phaser from 'phaser';
import { GROUPS } from '@/engine/types';
import { DEPTH, GROUP_STYLE, P, W } from '../layout';
import { TEXEL } from '../textures';
import { purchaseScene } from './purchase';
import { say, wait, type SceneKit } from './kit';

const COLORS = [0xffd35c, 0xff6a5a, 0x6ecbff, 0x8fe07a, 0xd79bff, 0xffffff];
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

/** «Повторить последнюю покупку»: последняя не отменённая покупка — сценой ещё раз. */
export async function replayScene(kit: SceneKit): Promise<void> {
  const { snapshot, facts } = kit.latest();
  const last = [...snapshot.purchases].filter((p) => p.cancelledAt === null).sort((a, b) => b.id - a.id)[0];
  if (!last) return;
  const slot = facts.tree.hung.find((h) => h.purchaseId === last.id)?.slot ?? null;
  await purchaseScene(kit, last, slot, 'full');
}

/** Салют над площадью (6 с): залпы искр в небе, цветные. */
export async function saluteScene(kit: SceneKit): Promise<void> {
  const { scene, rig } = kit;
  rig.wide(2);
  for (let k = 0; k < 9; k++) {
    burst(scene, rnd(W * 0.15, W * 0.85), rnd(120, 520), COLORS[k % COLORS.length]!, kit.weather.low);
    await wait(scene, 520);
  }
  await wait(scene, 1200);
}

/** Залп салюта; в лёгком режиме вдвое меньше искр и без светящихся ореолов (ADD тяжёл для слабой видеокарты). */
function burst(scene: Phaser.Scene, x: number, y: number, color: number, low = false): void {
  const n = low ? 13 : 26;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const s = scene.add.image(x, y, 'spark').setDepth(DEPTH.fx).setTint(color).setScale(rnd(0.5, 0.9));
    const glow = low ? null : scene.add.image(x, y, 'halo').setDepth(DEPTH.halo).setTint(color).setScale(0.2 * TEXEL.halo).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0.6);
    const r = rnd(150, 230);
    scene.tweens.add({ targets: glow ? [s, glow] : [s], x: x + Math.cos(a) * r, y: { value: y + Math.sin(a) * r + 70, ease: 'Sine.in' }, alpha: 0, duration: rnd(1000, 1400), ease: 'Cubic.out', onComplete: () => { s.destroy(); glow?.destroy(); } });
  }
}

/** Сцена открытия (10 с, 01.12 в 10:00 или по кнопке): гаснет и загорается свет, маскоты выбегают из домиков, радуются. */
export async function openingScene(kit: SceneKit): Promise<void> {
  const { scene, rig, weather } = kit;
  rig.wide(2);
  await weather.lightUp();
  say(scene, W / 2, 260, 'Лавка открыта! С наступающим!', 3000);
  await Promise.all(GROUPS.map(async (g, i) => {
    const m = kit.mascots[g];
    const t = m.own();
    const door = P(...GROUP_STYLE[g].door);
    Object.assign(m, { x: door.x, y: door.y });
    m.sync();
    weather.puff(door.x, door.y - 40, 10, 70, 40);
    await wait(scene, i * 220);
    await m.go([m.home], 420, t);
    await m.hop(56, t, 2);
    if (m.owns(t)) m.idle();
  }));
  kit.lead.pose('wave');
  await wait(scene, 1500);
  kit.lead.pose('stand');
}
