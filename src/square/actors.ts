/**
 * Актёры финала (спека финала, раздел 14): маскоты и люди одним интерфейсом — для поклона и праздника на площади.
 * Кадры «поклон, бросок, говорит, хлопает» — ряд финала (`MASCOT_EXTRA_POSE`); нет ряда — запасные позы (план 19.12):
 * поклон — приседанием-наклоном, бросок — `reach`, говорит — «стоит», хлопает — «радуется».
 */
import * as Phaser from 'phaser';
import { GROUPS } from '@/engine/types';
import { MASCOT_EXTRA_POSE, POSE } from './art';
import { PEOPLE, type ActorId, type PersonId } from './finale/picture';
import { MASCOT_SCALE, type Pt } from './layout';
import type { Mascot, Token } from './Mascot';
import type { People } from './People';
import { tween, wait, type SceneKit } from './scenes/kit';

export type ActorPose = 'stand' | 'wave' | 'joy' | 'bow' | 'throw' | 'talk' | 'clap';
export type { ActorId };

export interface Actor {
  readonly id: ActorId;
  /** точка на земле */
  readonly x: number;
  readonly y: number;
  own(): Token;
  owns(t: Token): boolean;
  go(path: readonly Pt[], speed: number, t: Token): Promise<void>;
  pose(p: ActorPose): void;
  face(dir: number): void;
  hop(height: number, t: Token, times?: number): Promise<void>;
  /** поклон: наклонился — задержка — выпрямился */
  bow(t: Token): Promise<void>;
  /** стоит лицом к зрителю */
  idle(): void;
  /** над головой — низ облачка реплики */
  head(): Pt;
}

/** Поклон без кадра: приседание с наклоном вперёд — вниз, задержка, вверх. */
async function dip(scene: Phaser.Scene, sprite: Phaser.GameObjects.Sprite, base: number, alive: () => boolean): Promise<void> {
  await tween(scene, { targets: sprite, scaleY: base * 0.84, scaleX: base * 1.05, duration: 320, ease: 'Sine.out' });
  if (!alive()) return;
  await wait(scene, 520);
  if (!alive()) return;
  await tween(scene, { targets: sprite, scaleY: base, scaleX: base, duration: 320, ease: 'Sine.inOut' });
}

const HEAD = 250;

class MascotActor implements Actor {
  constructor(private readonly m: Mascot) {}
  get id(): ActorId { return this.m.group; }
  get x(): number { return this.m.x; }
  get y(): number { return this.m.y; }
  own(): Token { return this.m.own(); }
  owns(t: Token): boolean { return this.m.owns(t); }
  go(path: readonly Pt[], speed: number, t: Token): Promise<void> { return this.m.go(path, speed, t); }
  pose(p: ActorPose): void {
    if ((p === 'throw' || p === 'talk' || p === 'clap') && this.m.poseFinale(MASCOT_EXTRA_POSE[p])) return;
    this.m.pose(p === 'throw' ? POSE.reach : p === 'wave' || p === 'joy' || p === 'clap' ? POSE.joy : POSE.stand);
  }
  face(dir: number): void { this.m.face(dir); }
  hop(height: number, t: Token, times = 1): Promise<void> { return this.m.hop(height, t, times); }
  async bow(t: Token): Promise<void> {
    if (this.m.poseFinale(MASCOT_EXTRA_POSE.bow)) {
      await wait(this.m.sprite.scene, 1100);
      if (this.m.owns(t)) this.m.pose(POSE.stand);
      return;
    }
    this.m.pose(POSE.stand);
    await dip(this.m.sprite.scene, this.m.sprite, MASCOT_SCALE, () => this.m.owns(t));
  }
  idle(): void { this.m.idle(); }
  head(): Pt { return { x: this.m.x, y: this.m.y - this.m.lift - HEAD }; }
}

class PersonActor implements Actor {
  constructor(private readonly people: People, readonly id: PersonId) {}
  get x(): number { return this.people.at(this.id).x; }
  get y(): number { return this.people.at(this.id).y; }
  own(): Token { return this.people.own(this.id); }
  owns(t: Token): boolean { return this.people.owns(this.id, t); }
  go(path: readonly Pt[], speed: number, t: Token): Promise<void> { return this.people.go(this.id, path, speed, t); }
  pose(p: ActorPose): void { this.people.pose(this.id, p); }
  face(dir: number): void { this.people.face(this.id, dir); }
  hop(height: number, t: Token, times = 1): Promise<void> { return this.people.hop(this.id, height, t, times); }
  async bow(t: Token): Promise<void> {
    const sprite = this.people.sprite(this.id);
    if (this.people.hasBow(this.id)) {
      this.people.pose(this.id, 'bow');
      await wait(sprite.scene, 1100);
      if (this.owns(t)) this.people.pose(this.id, 'stand');
      return;
    }
    await dip(sprite.scene, sprite, this.people.baseScale(this.id), () => this.owns(t));
  }
  idle(): void { this.people.pose(this.id, 'stand'); this.people.face(this.id, 1); }
  head(): Pt { const p = this.people.at(this.id); return { x: p.x, y: p.y - HEAD }; }
}

/** Все тринадцать: шесть маскотов, потом семеро людей. */
export function actorsOf(kit: Pick<SceneKit, 'mascots' | 'people'>): Actor[] {
  return [...GROUPS.map((g) => new MascotActor(kit.mascots[g])), ...PEOPLE.map((id) => new PersonActor(kit.people, id))];
}
