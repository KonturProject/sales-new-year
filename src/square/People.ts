import * as Phaser from 'phaser';
import type { ActorPose } from './actors';
import { CELL, FINALE_K, FINALE_ROLES, LEAD_EXTRA_POSE, LEAD_POSE, PEOPLE_POSE, STAFF_ROLES, type FinaleRole, type StaffRole } from './art';
import { DEFAULT_LOOK, type FinaleLook } from './finale/looks';
import { PEOPLE, type PersonId } from './finale/picture';
import { DEPTH, type Pt } from './layout';
import type { Token } from './Mascot';
import { hasFrame, peopleKey, staffKey, TEX, TEXEL } from './textures';

/** Рост людей финала — как у Круэллы у прилавка. */
export const PEOPLE_SCALE = 0.7;
const SCALE = PEOPLE_SCALE;
/** Кадр Круэллы без второго листа: бросок — «машет», говорит — «стоит», хлопает — «радуется», поклон — наклоном. */
const LEAD_OF: Record<ActorPose, number> = {
  stand: LEAD_POSE.stand, wave: LEAD_POSE.wave, joy: LEAD_POSE.joy, bow: LEAD_POSE.stand, throw: LEAD_POSE.wave, talk: LEAD_POSE.stand, clap: LEAD_POSE.joy,
};
const isRole = (id: PersonId): id is FinaleRole => (FINALE_ROLES as readonly string[]).includes(id);

/** Заглушка, если лист не загрузился: силуэт в цвете роли (пальто, голова, шарф) — тот же рост и опора. */
const STUB_COLOR: Record<FinaleRole | StaffRole, [string, string]> = {
  organizer: ['#2f5d8a', '#e9c27a'],
  sales: ['#8a2f4a', '#f4e6d0'],
  product: ['#2f7a5a', '#f2c94c'],
  training: ['#2446a8', '#f4ecdc'],
  trainer: ['#efe6d6', '#1f7a4a'],
  recruiter: ['#a82a2a', '#f4ecdc'],
};
const stubKey = (id: PersonId) => `people-stub-${id}`;
/** Листы финала (люди по фото, второй лист Круэллы) — в половину клетки: рисуются ×FINALE_K. */
const half = (key: string) => key === TEX.leadExtra || (key.startsWith('people-') && !key.startsWith('people-stub-'));
const scaleOf = (key: string) => SCALE * (half(key) ? FINALE_K : 1);

function drawStub(scene: Phaser.Scene, id: FinaleRole | StaffRole): void {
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

interface Fig { sprite: Phaser.GameObjects.Sprite; shadow: Phaser.GameObjects.Image; token: Token; lift: number; x: number; y: number }

/**
 * Семеро людей финала (спека финала, разделы 6, 14, 15.1): трое — листы по фото, по два образа (выбор — `setLook`), ещё
 * трое — по одному листу; Круэлла — её лист у прилавка и второй лист (поклон, замах, говорит, хлопает, шаг). Нет листа — заглушка, шаг — покачиванием.
 */
export class People {
  private readonly figs = new Map<PersonId, Fig>();
  private look: FinaleLook = { ...DEFAULT_LOOK };

  constructor(private readonly scene: Phaser.Scene) {
    for (const id of PEOPLE) {
      const [key, frame] = this.frameOf(id, 'stand');
      const sprite = scene.add.sprite(0, 0, key, frame).setOrigin(0.5, CELL.foot / CELL.h).setScale(SCALE).setVisible(false);
      const shadow = scene.add.image(0, 0, 'shadow').setDepth(DEPTH.pool).setAlpha(0.3).setScale(0.95 * TEXEL.shadow, 0.6 * TEXEL.shadow).setVisible(false);
      this.figs.set(id, { sprite, shadow, token: { id: 0 }, lift: 0, x: 0, y: 0 });
    }
  }

  private fig(id: PersonId): Fig { return this.figs.get(id)!; }

  /** Лист человека в нынешнем образе загружен. */
  private sheet(id: PersonId): string | null {
    if (id === 'lead') return null;
    const key = isRole(id) ? peopleKey(id, this.look[id]) : staffKey(id);
    return hasFrame(this.scene, key, 0) ? key : null;
  }

  private leadExtra(): boolean { return hasFrame(this.scene, TEX.leadExtra, 0); }

  /** Картинка и кадр позы: лист по фото, второй лист Круэллы или запасной кадр (заглушка). */
  private frameOf(id: PersonId, p: ActorPose): [string, number | undefined] {
    const sheet = this.sheet(id);
    if (sheet) return [sheet, PEOPLE_POSE[p]];
    if (id !== 'lead') { drawStub(this.scene, id); return [stubKey(id), undefined]; }
    if (p !== 'stand' && p !== 'wave' && p !== 'joy' && this.leadExtra()) return [TEX.leadExtra, LEAD_EXTRA_POSE[p]];
    return [TEX.lead, LEAD_OF[p]];
  }

  private walkFrame(id: PersonId, i: number): [string, number] | null {
    const sheet = this.sheet(id);
    if (sheet) return [sheet, PEOPLE_POSE.walk[i % 4]!];
    if (id === 'lead' && this.leadExtra()) return [TEX.leadExtra, LEAD_EXTRA_POSE.walk[i % 4]!];
    return null;
  }

  private setFrame(f: Fig, [key, frame]: [string, number | undefined]): void {
    if (f.sprite.texture.key !== key) f.sprite.setTexture(key, frame).setScale(scaleOf(key));
    else if (frame !== undefined) f.sprite.setFrame(frame);
  }

  /** Масштаб фигуры при её нынешнем листе (для наклона-поклона). */
  baseScale(id: PersonId): number { return scaleOf(this.fig(id).sprite.texture.key); }

  /**
   * Образы троих (спека 14.11) и догрузившиеся листы остальных: наряд меняется на месте, в той же позе, — как только лист образа загружен (листы финала
   * грузятся по требованию, поэтому зовётся при каждом обновлении).
   */
  setLook(look: FinaleLook): void {
    this.look = { ...look };
    for (const r of [...FINALE_ROLES, ...STAFF_ROLES]) {
      const f = this.fig(r);
      const sheet = this.sheet(r);
      if (!sheet || f.sprite.texture.key === sheet) continue;
      // с листа другого образа — тот же кадр; с заглушки — «стоит»
      const fromSheet = f.sprite.texture.key.startsWith('people-') && !f.sprite.texture.key.startsWith('people-stub-');
      f.sprite.setTexture(sheet, fromSheet ? Number(f.sprite.frame.name) : PEOPLE_POSE.stand).setScale(scaleOf(sheet));
    }
  }

  /** Есть свой кадр поклона (лист по фото или второй лист Круэллы). */
  hasBow(id: PersonId): boolean { return this.sheet(id) !== null || (id === 'lead' && this.leadExtra()); }

  get visible(): boolean { return [...this.figs.values()].some((f) => f.sprite.visible); }

  /** Где человек сейчас — точка на земле (для проверок, камеры и праздника). */
  at(id: PersonId): Pt { const f = this.fig(id); return { x: f.x, y: f.y }; }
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
    f.sprite.setScale(scaleOf(f.sprite.texture.key)).setAngle(0);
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
    f.sprite.setVisible(true).setFlipX(false).setAngle(0).setScale(scaleOf(f.sprite.texture.key));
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
    this.setFrame(this.fig(id), this.frameOf(id, p));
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
          const step = this.walkFrame(id, Math.floor(run / 50));
          f.lift = step ? 0 : (Math.floor(run / 50) % 2 ? 8 : 0);
          this.place(f, { x, y });
          if (step) this.setFrame(f, step);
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
