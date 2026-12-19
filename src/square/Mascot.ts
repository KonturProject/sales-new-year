import * as Phaser from 'phaser';
import type { GroupCode } from '@/engine/types';
import { CELL, FINALE_K, POSE } from './art';
import { DEPTH, GROUP_STYLE, MASCOT_SCALE, P, type Pt } from './layout';
import { hasFrame, mascotExtraKey, mascotKey, TEXEL } from './textures';

/** Право на движение маскота: новое движение берёт новый жетон, прежнее с чужим жетоном останавливается. */
export interface Token { readonly id: number }

const tween = (scene: Phaser.Scene, cfg: Phaser.Types.Tweens.TweenBuilderConfig) =>
  new Promise<void>((resolve) => { scene.tweens.add({ ...cfg, onComplete: () => resolve(), onStop: () => resolve() }); });

/** Маскот группы: лист из 8 поз, овал-тень на земле (свечения на персонажах нет). */
export class Mascot {
  x: number;
  y: number;
  lift = 0;
  readonly home: Pt;
  readonly sprite: Phaser.GameObjects.Sprite;
  private readonly shadow: Phaser.GameObjects.Image;
  private token: Token = { id: 0 };
  private run = 0;
  private step = 0;
  /** глубина поверх ёлки на время прыжка к ветке */
  depthOverride: number | null = null;
  /** что маскот держит (коробка), едет вместе с ним */
  carry: Phaser.GameObjects.Image | null = null;
  onStep: ((x: number, y: number, dx: number, dy: number) => void) | null = null;

  constructor(private readonly scene: Phaser.Scene, readonly group: GroupCode) {
    this.home = P(...GROUP_STYLE[group].home);
    this.x = this.home.x;
    this.y = this.home.y;
    const ready = hasFrame(scene, mascotKey(group));
    this.shadow = scene.add.image(this.x, this.y, 'shadow').setDepth(DEPTH.pool).setAlpha(0.34).setScale(1.05 * TEXEL.shadow, 0.68 * TEXEL.shadow).setVisible(ready);
    this.sprite = scene.add.sprite(this.x, this.y, ready ? mascotKey(group) : '__DEFAULT', ready ? POSE.stand : undefined)
      .setOrigin(0.5, CELL.foot / CELL.h).setScale(MASCOT_SCALE).setVisible(ready);
    this.sync();
  }

  /** Лист догрузился позже: маскот появляется на месте. */
  attach(): void {
    if (this.sprite.visible || !hasFrame(this.scene, mascotKey(this.group))) return;
    this.sprite.setTexture(mascotKey(this.group), POSE.stand).setVisible(true);
    this.shadow.setVisible(true);
  }

  get ready(): boolean { return this.sprite.visible; }

  /** Новый хозяин движения: прежние твины маскота останавливаются. */
  own(): Token {
    this.scene.tweens.killTweensOf(this);
    this.scene.tweens.killTweensOf(this.sprite);
    // с кадра финала (лист в половину клетки) — обратно на лист маскота
    if (this.ready && this.sprite.texture.key !== mascotKey(this.group)) this.sprite.setTexture(mascotKey(this.group), POSE.stand);
    this.sprite.setScale(MASCOT_SCALE).setRotation(0);
    this.token = { id: this.token.id + 1 };
    return this.token;
  }

  owns(t: Token): boolean { return t === this.token; }

  sync(): void {
    this.sprite.setPosition(this.x, this.y - this.lift).setDepth(this.depthOverride ?? this.y);
    const k = 1 - Math.min(0.5, this.lift / 900);
    this.shadow.setPosition(this.x, this.y - 3).setScale(1.05 * k * TEXEL.shadow, 0.68 * k * TEXEL.shadow);
    if (this.carry) this.carry.setPosition(this.x + (this.sprite.flipX ? -40 : 40), this.y - this.lift - 80).setDepth(this.y + 1);
  }

  pose(frame: number): void {
    if (!this.ready) return;
    // после кадра финала (свой ряд) — обратно на лист маскота
    if (this.sprite.texture.key !== mascotKey(this.group)) this.sprite.setTexture(mascotKey(this.group), frame).setScale(MASCOT_SCALE);
    else this.sprite.setFrame(frame);
  }

  /** Кадр ряда финала (поклон, замах, говорит, хлопает — `MASCOT_EXTRA_POSE`); ряда нет — `false`, поза прежняя. */
  poseFinale(frame: number): boolean {
    const key = mascotExtraKey(this.group);
    if (!this.ready || !hasFrame(this.scene, key, frame)) return false;
    // ряд финала — в половину клетки: рисуется ×FINALE_K
    this.sprite.setTexture(key, frame).setScale(MASCOT_SCALE * FINALE_K);
    return true;
  }
  face(dir: number): void { this.sprite.setFlipX(dir < 0); }
  idle(): void {
    this.pose(POSE.stand);
    this.sprite.setFlipX(false).setRotation(0).setScale(MASCOT_SCALE);
  }

  /** Бег по точкам мира; длина шага задаёт кадр, чтобы ноги не скользили. Чужой жетон — остановка на месте. */
  async go(points: readonly Pt[], speed: number, t: Token, frames: readonly number[] = POSE.run): Promise<void> {
    for (const target of points) {
      if (!this.owns(t)) return;
      const dx = target.x - this.x;
      const dy = target.y - this.y;
      const dist = Math.hypot(dx, dy);
      // шаг короче 4 px — сразу в точку: иначе маскот так и стоит в 3 px от дома, «не дома»
      if (dist < 4) { this.x = target.x; this.y = target.y; this.sync(); continue; }
      if (Math.abs(dx) > 6) this.face(dx);
      const from = { x: this.x, y: this.y };
      const o = { t: 0 };
      await tween(this.scene, {
        targets: o, t: 1, duration: (dist / speed) * 1000, ease: 'Linear',
        onUpdate: (tw) => {
          if (!this.owns(t)) { tw.stop(); return; }
          const nx = from.x + dx * o.t;
          const ny = from.y + dy * o.t;
          this.run += Math.hypot(nx - this.x, ny - this.y);
          this.x = nx;
          this.y = ny;
          const f = Math.floor(this.run / 50) % 4;
          this.pose(this.carry ? POSE.box : frames[f % frames.length]!);
          this.lift = f % 2 === 1 ? 10 : 0;
          const s = Math.floor(this.run / 54);
          if (s !== this.step) { this.step = s; this.onStep?.(this.x + (s % 2 ? 9 : -9), this.y - 2, dx, dy); }
          this.sync();
        },
      });
      // последний onUpdate бывает до конца твина (длинный кадр на медленном ТВ): встать точно в точку, иначе
      // маскот остаётся в 2–3 px от дома и «не дома» навсегда (короче 4 px ходьба не начинается)
      if (this.owns(t)) { this.x = target.x; this.y = target.y; this.sync(); }
    }
    if (this.owns(t)) { this.lift = 0; this.sync(); }
  }

  /** Подпрыгнуть от радости (высота в мире). */
  async hop(height: number, t: Token, times = 1): Promise<void> {
    const s = MASCOT_SCALE;
    // прыжок — с листа маскота (масштаб приседа считается от него)
    if (this.ready && this.sprite.texture.key !== mascotKey(this.group)) this.pose(POSE.joy);
    for (let i = 0; i < times && this.owns(t); i++) {
      // присел — плавно вверх — мягкое приземление с пружинкой (без рывков)
      await tween(this.scene, { targets: this.sprite, scaleY: s * 0.92, scaleX: s * 1.04, duration: 140, ease: 'Sine.out' });
      this.pose(POSE.joy);
      this.scene.tweens.add({ targets: this.sprite, scaleY: s * 1.04, scaleX: s * 0.98, duration: 200, ease: 'Sine.out' });
      await tween(this.scene, { targets: this, lift: height, duration: 340, ease: 'Sine.out', onUpdate: () => this.sync() });
      await tween(this.scene, { targets: this, lift: 0, duration: 320, ease: 'Sine.in', onUpdate: () => this.sync() });
      await tween(this.scene, { targets: this.sprite, scaleY: s * 0.94, scaleX: s * 1.03, duration: 110, ease: 'Sine.out', yoyo: true });
    }
    if (this.owns(t)) { this.lift = 0; this.sprite.setScale(s); this.sync(); }
  }

  /** Плавный поворот: сжаться по ширине, развернуться, расправиться (вместо мгновенного зеркала). */
  async turn(dir: number, t: Token): Promise<void> {
    if (!this.owns(t) || (dir < 0) === this.sprite.flipX) return;
    const s = MASCOT_SCALE;
    await tween(this.scene, { targets: this.sprite, scaleX: s * 0.15, duration: 170, ease: 'Sine.in' });
    if (!this.owns(t)) return;
    this.face(dir);
    await tween(this.scene, { targets: this.sprite, scaleX: s, duration: 190, ease: 'Sine.out' });
  }

  /** Сразу дома, в покое (базовая линия, отмена сцены). */
  reset(): void {
    this.own();
    this.carry?.destroy();
    this.carry = null;
    this.x = this.home.x;
    this.y = this.home.y;
    this.lift = 0;
    this.depthOverride = null;
    this.idle();
    this.sync();
  }

  /** Дома — в пределах 4 px от своей точки (на глаз не отличить; сдвиги на 2–3 px после длинных кадров бывают). */
  get atHome(): boolean { return Math.hypot(this.x - this.home.x, this.y - this.home.y) < 4 && this.lift === 0; }
}
