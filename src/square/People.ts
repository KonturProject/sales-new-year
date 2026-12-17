import * as Phaser from 'phaser';
import { CELL, LEAD_POSE } from './art';
import type { PersonId } from './finale/picture';
import { DEPTH, type Pt } from './layout';
import { hasFrame, TEX, TEXEL } from './textures';

/** Рост людей финала — как у Круэллы у прилавка. */
const SCALE = 0.7;
/** Кадры листа человека (задача 8): стоит, машет, радуется, поклон, шаг ×4. Круэлла — её лист у прилавка. */
export const PEOPLE_POSE = { stand: 0, wave: 1, joy: 2, bow: 3, walk: [4, 5, 6, 7] } as const;
type Pose = 'stand' | 'wave' | 'joy' | 'bow';
const LEAD_OF: Record<Pose, number> = { stand: LEAD_POSE.stand, wave: LEAD_POSE.wave, joy: LEAD_POSE.joy, bow: LEAD_POSE.stand };

/** Заглушка, пока нет листов по фото: силуэт в цвете роли (пальто, голова, шарф) — тот же рост и опора. */
const STUB_COLOR: Record<Exclude<PersonId, 'lead'>, [string, string]> = {
  organizer: ['#2f5d8a', '#e9c27a'],
  sales: ['#8a2f4a', '#f4e6d0'],
  product: ['#2f7a5a', '#f2c94c'],
};
const sheetKey = (id: PersonId) => `people-${id}`;
const stubKey = (id: PersonId) => `people-stub-${id}`;

function drawStub(scene: Phaser.Scene, id: Exclude<PersonId, 'lead'>): void {
  const key = stubKey(id);
  if (scene.textures.exists(key)) return;
  const t = scene.textures.createCanvas(key, CELL.w, CELL.h)!;
  const c = t.getContext();
  const [coat, scarf] = STUB_COLOR[id];
  const cx = CELL.w / 2;
  const foot = CELL.foot;
  c.fillStyle = '#2a1a10';
  c.fillRect(cx - 34, foot - 40, 26, 40);
  c.fillRect(cx + 8, foot - 40, 26, 40);
  c.fillStyle = coat;
  c.beginPath();
  c.moveTo(cx - 70, foot - 36);
  c.quadraticCurveTo(cx - 60, foot - 210, cx, foot - 228);
  c.quadraticCurveTo(cx + 60, foot - 210, cx + 70, foot - 36);
  c.closePath();
  c.fill();
  c.fillStyle = scarf;
  c.fillRect(cx - 42, foot - 226, 84, 22);
  c.fillStyle = '#f2d2b6';
  c.beginPath();
  c.arc(cx, foot - 262, 40, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#4a2c1c';
  c.beginPath();
  c.arc(cx, foot - 274, 42, Math.PI, Math.PI * 2);
  c.fill();
  t.refresh();
}

interface Fig { sprite: Phaser.GameObjects.Sprite; shadow: Phaser.GameObjects.Image; sheet: boolean }

/**
 * Четверо людей финала (спека финала, раздел 6): выходят в центр в шаге 7 и стоят в финальной картине. Есть лист
 * (задача 8) — его кадры; нет — заглушка (Круэлла — её лист у прилавка). Шаг без кадров шага — покачиванием.
 */
export class People {
  private readonly figs = new Map<PersonId, Fig>();

  constructor(private readonly scene: Phaser.Scene) {
    for (const id of ['organizer', 'lead', 'sales', 'product'] as const) {
      const sheet = hasFrame(scene, sheetKey(id), 0);
      let key = sheetKey(id);
      if (!sheet) {
        if (id === 'lead') key = TEX.lead;
        else { drawStub(scene, id); key = stubKey(id); }
      }
      const sprite = scene.add.sprite(0, 0, key, sheet || id === 'lead' ? 0 : undefined).setOrigin(0.5, CELL.foot / CELL.h).setScale(SCALE).setVisible(false);
      const shadow = scene.add.image(0, 0, 'shadow').setDepth(DEPTH.pool).setAlpha(0.3).setScale(0.95 * TEXEL.shadow, 0.6 * TEXEL.shadow).setVisible(false);
      this.figs.set(id, { sprite, shadow, sheet });
    }
  }

  private fig(id: PersonId): Fig { return this.figs.get(id)!; }

  get visible(): boolean { return [...this.figs.values()].some((f) => f.sprite.visible); }

  /** Где человек сейчас (для проверок и камеры). */
  at(id: PersonId): Pt { const s = this.fig(id).sprite; return { x: s.x, y: s.y }; }

  private place(f: Fig, p: Pt): void {
    f.sprite.setPosition(p.x, p.y).setDepth(p.y);
    f.shadow.setPosition(p.x, p.y - 3);
  }

  show(id: PersonId, p: Pt): void {
    const f = this.fig(id);
    this.scene.tweens.killTweensOf(f.sprite);
    this.place(f, p);
    f.sprite.setVisible(true).setFlipX(false).setAngle(0).setScale(SCALE);
    f.shadow.setVisible(true);
    this.pose(id, 'stand');
  }

  placeAll(spots: Record<PersonId, Pt>): void {
    for (const [id, p] of Object.entries(spots) as [PersonId, Pt][]) this.show(id, p);
  }

  hideAll(): void {
    for (const f of this.figs.values()) {
      this.scene.tweens.killTweensOf(f.sprite);
      f.sprite.setVisible(false);
      f.shadow.setVisible(false);
    }
  }

  pose(id: PersonId, p: Pose): void {
    const f = this.fig(id);
    if (f.sheet) f.sprite.setFrame(PEOPLE_POSE[p]);
    else if (id === 'lead') f.sprite.setFrame(LEAD_OF[p]);
    // поклон без кадра — наклон
    if (!f.sheet) f.sprite.setAngle(p === 'bow' ? (f.sprite.flipX ? 8 : -8) : 0);
  }

  /** Идти по точкам мира со скоростью `speed` (px/с); без кадров шага — покачивание. */
  async walk(id: PersonId, path: readonly Pt[], speed: number): Promise<void> {
    const f = this.fig(id);
    for (const to of path) {
      const from = { x: f.sprite.x, y: f.sprite.y };
      const dist = Math.hypot(to.x - from.x, to.y - from.y);
      if (dist < 4) continue;
      if (Math.abs(to.x - from.x) > 6) f.sprite.setFlipX(to.x < from.x);
      const o = { t: 0 };
      let run = 0;
      await new Promise<void>((done) => this.scene.tweens.add({
        targets: o, t: 1, duration: (dist / speed) * 1000, ease: 'Linear', onComplete: () => done(), onStop: () => done(),
        onUpdate: () => {
          const x = from.x + (to.x - from.x) * o.t;
          const y = from.y + (to.y - from.y) * o.t;
          run += Math.hypot(x - f.sprite.x, y - f.sprite.y);
          this.place(f, { x, y });
          if (f.sheet) f.sprite.setFrame(PEOPLE_POSE.walk[Math.floor(run / 50) % 4]!);
          else f.sprite.setY(y - (Math.floor(run / 50) % 2 ? 8 : 0));
        },
      }));
      this.place(f, to);
    }
    f.sprite.setFlipX(false);
    this.pose(id, 'stand');
  }
}
