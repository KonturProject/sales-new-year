import * as Phaser from 'phaser';
import type { ActorPose } from './actors';
import { CELL, LEAD_POSE } from './art';
import type { PersonId } from './finale/picture';
import { DEPTH, type Pt } from './layout';
import type { Token } from './Mascot';
import { hasFrame, TEX, TEXEL } from './textures';

/** Рост людей финала — как у Круэллы у прилавка. */
export const PEOPLE_SCALE = 0.7;
const SCALE = PEOPLE_SCALE;
/** Кадры листа человека (задача 8): стоит, машет, радуется, поклон, шаг ×4. Круэлла — её лист у прилавка. */
export const PEOPLE_POSE = { stand: 0, wave: 1, joy: 2, bow: 3, walk: [4, 5, 6, 7] } as const;
/** Без своего кадра: бросок — «машет», говорит — «стоит», хлопает — «радуется»; поклон — наклоном (`bow` у актёра). */
const SHEET_OF: Record<ActorPose, number> = {
  stand: PEOPLE_POSE.stand, wave: PEOPLE_POSE.wave, joy: PEOPLE_POSE.joy, bow: PEOPLE_POSE.bow, throw: PEOPLE_POSE.wave, talk: PEOPLE_POSE.stand, clap: PEOPLE_POSE.joy,
};
const LEAD_OF: Record<ActorPose, number> = {
  stand: LEAD_POSE.stand, wave: LEAD_POSE.wave, joy: LEAD_POSE.joy, bow: LEAD_POSE.stand, throw: LEAD_POSE.wave, talk: LEAD_POSE.stand, clap: LEAD_POSE.joy,
};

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

interface Fig { sprite: Phaser.GameObjects.Sprite; shadow: Phaser.GameObjects.Image; sheet: boolean; token: Token; lift: number; x: number; y: number }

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
      this.figs.set(id, { sprite, shadow, sheet, token: { id: 0 }, lift: 0, x: 0, y: 0 });
    }
  }

  private fig(id: PersonId): Fig { return this.figs.get(id)!; }

  get visible(): boolean { return [...this.figs.values()].some((f) => f.sprite.visible); }

  /** Где человек сейчас — точка на земле (для проверок, камеры и праздника). */
  at(id: PersonId): Pt { const f = this.fig(id); return { x: f.x, y: f.y }; }
  /** Лист по фото есть (кадры поклона и шага свои). */
  hasSheet(id: PersonId): boolean { return this.fig(id).sheet; }
  sprite(id: PersonId): Phaser.GameObjects.Sprite { return this.fig(id).sprite; }

  private place(f: Fig, p: Pt): void {
    f.x = p.x;
    f.y = p.y;
    f.sprite.setPosition(p.x, p.y - f.lift).setDepth(p.y);
    f.shadow.setPosition(p.x, p.y - 3);
  }

  /** Новый хозяин движения человека (как у маскота): прежние твины останавливаются. */
  own(id: PersonId): Token {
    const f = this.fig(id);
    this.scene.tweens.killTweensOf(f);
    this.scene.tweens.killTweensOf(f.sprite);
    f.sprite.setScale(SCALE).setAngle(0);
    f.lift = 0;
    this.place(f, { x: f.x, y: f.y });
    f.token = { id: f.token.id + 1 };
    return f.token;
  }

  owns(id: PersonId, t: Token): boolean { return this.fig(id).token === t; }

  face(id: PersonId, dir: number): void { this.fig(id).sprite.setFlipX(dir < 0); }

  show(id: PersonId, p: Pt): void {
    const f = this.fig(id);
    this.own(id);
    this.place(f, p);
    f.sprite.setVisible(true).setFlipX(false).setAngle(0).setScale(SCALE);
    f.shadow.setVisible(true);
    this.pose(id, 'stand');
  }

  placeAll(spots: Record<PersonId, Pt>): void {
    for (const [id, p] of Object.entries(spots) as [PersonId, Pt][]) this.show(id, p);
  }

  hideAll(): void {
    for (const [id, f] of this.figs) {
      this.own(id);
      f.sprite.setVisible(false);
      f.shadow.setVisible(false);
    }
  }

  pose(id: PersonId, p: ActorPose): void {
    const f = this.fig(id);
    if (f.sheet) f.sprite.setFrame(SHEET_OF[p]);
    else if (id === 'lead') f.sprite.setFrame(LEAD_OF[p]);
  }

  /** Идти по точкам мира со скоростью `speed` (px/с); без кадров шага — покачивание. */
  walk(id: PersonId, path: readonly Pt[], speed: number): Promise<void> {
    return this.go(id, path, speed, this.own(id));
  }

  /** Идти с жетоном: чужой жетон — остановка на месте. В конце — лицом к зрителю, «стоит». */
  async go(id: PersonId, path: readonly Pt[], speed: number, t: Token): Promise<void> {
    const f = this.fig(id);
    for (const to of path) {
      if (!this.owns(id, t)) return;
      const from = { x: f.x, y: f.y };
      const dist = Math.hypot(to.x - from.x, to.y - from.y);
      if (dist < 4) { this.place(f, to); continue; }
      if (Math.abs(to.x - from.x) > 6) f.sprite.setFlipX(to.x < from.x);
      const o = { t: 0 };
      let run = 0;
      await new Promise<void>((done) => this.scene.tweens.add({
        targets: o, t: 1, duration: (dist / speed) * 1000, ease: 'Linear', onComplete: () => done(), onStop: () => done(),
        onUpdate: (tw) => {
          if (!this.owns(id, t)) { tw.stop(); return; }
          const x = from.x + (to.x - from.x) * o.t;
          const y = from.y + (to.y - from.y) * o.t;
          run += Math.hypot(x - f.x, y - f.y);
          f.lift = f.sheet ? 0 : (Math.floor(run / 50) % 2 ? 8 : 0);
          this.place(f, { x, y });
          if (f.sheet) f.sprite.setFrame(PEOPLE_POSE.walk[Math.floor(run / 50) % 4]!);
        },
      }));
      if (this.owns(id, t)) { f.lift = 0; this.place(f, to); }
    }
    if (!this.owns(id, t)) return;
    f.lift = 0;
    this.place(f, { x: f.x, y: f.y });
    f.sprite.setFlipX(false);
    this.pose(id, 'stand');
  }

  /** Подпрыгнуть от радости (высота в мире), `times` раз. */
  async hop(id: PersonId, height: number, t: Token, times = 1): Promise<void> {
    const f = this.fig(id);
    for (let i = 0; i < times && this.owns(id, t); i++) {
      await new Promise<void>((done) => this.scene.tweens.add({
        targets: f, lift: height, duration: 320, ease: 'Sine.out', yoyo: true, onUpdate: () => this.place(f, { x: f.x, y: f.y }), onComplete: () => done(), onStop: () => done(),
      }));
    }
    if (this.owns(id, t)) { f.lift = 0; this.place(f, { x: f.x, y: f.y }); }
  }
}
