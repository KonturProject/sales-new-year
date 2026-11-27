import * as Phaser from 'phaser';
import type { Snapshot } from '@/data/api';
import type { Facts } from '@/data/facts';
import type { GroupCode } from '@/engine/types';
import { LEAD_POSE } from '../art';
import type { House } from '../House';
import { CELL } from '../art';
import { DEPTH, P, SHOP } from '../layout';
import type { Mascot } from '../Mascot';
import type { Rig } from '../rig';
import { hasFrame, TEX } from '../textures';
import type { Tree } from '../Tree';
import type { Weather } from '../Weather';

/** Всё, чем сцены двигают площадь. `facts` и `snapshot` — последние известные (для имён и итоговых чисел). */
export interface SceneKit {
  scene: Phaser.Scene;
  rig: Rig;
  tree: Tree;
  weather: Weather;
  lead: Lead;
  mascots: Record<GroupCode, Mascot>;
  houses: Record<GroupCode, House>;
  latest(): { snapshot: Snapshot; facts: Facts };
  /** покупка начала показываться: экран запоминает её номер (после перезагрузки не повторит) */
  markSeen(purchaseId: number): void;
}

export const wait = (scene: Phaser.Scene, ms: number) => new Promise<void>((r) => scene.time.delayedCall(ms, () => r()));
export const tween = (scene: Phaser.Scene, cfg: Phaser.Types.Tweens.TweenBuilderConfig) =>
  new Promise<void>((r) => { scene.tweens.add({ ...cfg, onComplete: () => r(), onStop: () => r() }); });

/** Круэлла у прилавка: стоит, встречает покупателя, отдаёт коробку, радуется. */
export class Lead {
  private readonly sprite: Phaser.GameObjects.Sprite | null;

  constructor(private readonly scene: Phaser.Scene) {
    const p = P(...SHOP.lead);
    this.sprite = hasFrame(scene, TEX.lead, LEAD_POSE.stand)
      ? scene.add.sprite(p.x, p.y, TEX.lead, LEAD_POSE.stand).setOrigin(0.5, CELL.foot / CELL.h).setScale(0.7).setDepth(p.y)
      : null;
    if (this.sprite) scene.add.image(p.x, p.y - 3, 'shadow').setDepth(DEPTH.pool).setAlpha(0.3).setScale(0.95, 0.6);
  }

  pose(name: keyof typeof LEAD_POSE): void { this.sprite?.setFrame(LEAD_POSE[name]); }

  async joy(): Promise<void> {
    if (!this.sprite) return;
    this.pose('joy');
    await tween(this.scene, { targets: this.sprite, y: this.sprite.y - 26, duration: 200, yoyo: true, ease: 'Quad.out' });
    this.pose('stand');
  }
}

/** Плашка над игрушкой: «Фамилия И.» на 3 секунды. */
export function namePlate(scene: Phaser.Scene, x: number, y: number, text: string): void {
  const t = scene.add.text(x, y - 34, text, {
    fontFamily: "'Nunito Variable', Nunito, 'Trebuchet MS', sans-serif", fontSize: '26px', fontStyle: '900', color: '#fff3dc', backgroundColor: '#4a2c1cdd',
    padding: { x: 12, y: 5 }, resolution: 2,
  }).setOrigin(0.5, 1).setDepth(DEPTH.top).setAlpha(0);
  scene.tweens.add({ targets: t, alpha: 1, y: y - 46, duration: 300, ease: 'Back.out' });
  scene.tweens.add({ targets: t, alpha: 0, delay: 3000, duration: 400, onComplete: () => t.destroy() });
}
