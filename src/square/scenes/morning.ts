import * as Phaser from 'phaser';
import { GROUPS, type GroupCode } from '@/engine/types';
import { DEPTH, GROUP_STYLE, HOUSE_ANCHORS, P, W } from '../layout';
import { wait, type SceneKit } from './kit';

const FONT = "'Nunito Variable', Nunito, 'Trebuchet MS', sans-serif";
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

/**
 * Итоги утра (≤ 25 с): из домиков вылетают снежинки и ключики, над крышей — «+5 ❄ +7 🔑» (значки рисует код).
 * Домики по очереди, через 0,7 с.
 */
export async function morningScene(kit: SceneKit, flakes: Record<GroupCode, number>, keys: Record<GroupCode, number>): Promise<void> {
  const { scene, rig } = kit;
  rig.wide(1.8);
  const who = GROUPS.filter((g) => flakes[g] > 0 || keys[g] > 0);
  for (const g of who) {
    burst(scene, g, flakes[g], keys[g]);
    await wait(scene, 700);
  }
  await wait(scene, 4200);
}

function burst(scene: Phaser.Scene, g: GroupCode, flakes: number, keys: number): void {
  const a = HOUSE_ANCHORS[g].roof;
  const roof = P(a.x, a.y);
  const door = P(...GROUP_STYLE[g].door);
  const fly = (key: string, n: number) => {
    for (let i = 0; i < Math.min(8, n); i++) {
      const s = scene.add.image(door.x + rnd(-30, 30), door.y - 40, key).setDepth(DEPTH.fx).setScale(0.2).setAlpha(0);
      scene.tweens.add({
        targets: s, x: roof.x + rnd(-140, 140), y: roof.y - rnd(60, 190), scale: rnd(0.7, 1), alpha: { from: 1, to: 0 }, angle: rnd(-90, 90),
        delay: i * 120, duration: 1600, ease: 'Sine.out', onComplete: () => s.destroy(),
      });
    }
  };
  if (flakes > 0) fly('snowflake', flakes);
  if (keys > 0) fly('key', keys);
  const parts: Phaser.GameObjects.GameObject[] = [];
  let x = 0;
  const text = (t: string) => {
    const o = scene.add.text(x, 0, t, { fontFamily: FONT, fontSize: '40px', fontStyle: '900', color: '#fff3dc', stroke: '#4a2c1c', strokeThickness: 7 }).setOrigin(0, 0.5);
    x += o.width + 6;
    parts.push(o);
  };
  const icon = (key: string, scale: number) => {
    const o = scene.add.image(x, 0, key).setOrigin(0, 0.5).setScale(scale);
    x += o.displayWidth + 14;
    parts.push(o);
  };
  text(g);
  x += 6;
  if (flakes > 0) { text(`+${flakes}`); icon('snowflake', 0.95); }
  if (keys > 0) { text(`+${keys}`); icon('key', 1.05); }
  // надпись над крышей, но не выше края площади (у верхних домиков крыша у самого края)
  const top = Math.max(70, roof.y - 150);
  const label = scene.add.container(Math.min(Math.max(roof.x - x / 2, 20), W - x - 20), top + 40, parts).setDepth(DEPTH.top).setAlpha(0);
  scene.tweens.add({ targets: label, alpha: 1, y: top, duration: 420, ease: 'Back.out' });
  scene.tweens.add({ targets: label, alpha: 0, delay: 4200, duration: 500, onComplete: () => label.destroy() });
}
