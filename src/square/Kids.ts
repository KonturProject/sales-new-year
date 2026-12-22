import * as Phaser from 'phaser';
import { GROUPS, type GroupCode } from '@/engine/types';
import type { Doors } from './Doors';
import { chaseLoop } from './finale/party';
import { cheerKid, inKidArea, KID_POSE, kidPath, makeKids, nextDeed, placeKid, poseKid, sendKid, stepKid, stillKid, type Kid } from './finale/kids';
import { DEPTH, type Pt } from './layout';
import { wait } from './scenes/kit';
import { hasFrame, KID_CELL, TEX } from './textures';
import type { Weather } from './Weather';

type Count = Record<GroupCode, number>;
interface Fig { s: Phaser.GameObjects.Sprite; shadow: Phaser.GameObjects.Image }
interface Ball { o: Phaser.GameObjects.Arc; from: Pt; to: Kid; t: number; ms: number }

const RUN = 430;
const ROAM = 270;
/** Из двери — друг за другом. */
const GAP_MS = 210;
/** Лист качается с сайта, когда финал уже начался: двери ждут его, но не дольше — ночь идёт дальше и без малышей. */
const SHEET_MS = 4000;
/** Праздник: как часто малыш придумывает себе дело. */
const DEED_MS = { normal: 420, low: 800 };
const BALLS = 4;
const sum = (c: Count) => GROUPS.reduce((s, g) => s + c[g], 0);

/**
 * Малыши групп на площади (спека 15.2): по одному на сотрудника. Всех двигает один `update` — без твина на каждого и без
 * следов на снегу: полсотни фигур не должны нагрузить слабый компьютер. Лист ещё не загрузился — малыши уже бегут
 * невидимыми и появятся там, где они сейчас. До финала их нет: ни фигур, ни листа.
 */
export class Kids {
  private kids: Kid[] = [];
  private figs: Fig[] = [];
  private count: Count | null = null;
  private balls: Ball[] = [];
  private deedIn = 0;
  /** поколение: после `hideAll` и `placeAll` прежний выбег из домиков ничего не меняет */
  private gen = 0;
  private arrived: (() => void) | null = null;
  readonly stats = { train: 0, snowball: 0, roam: 0, wave: 0 };

  constructor(private readonly scene: Phaser.Scene, private readonly weather: Weather, private readonly doors: Doors) {}

  get list(): readonly Kid[] { return this.kids; }
  get visible(): boolean { return this.kids.some((k) => k.out); }
  /** Для проверок: точка — на брусчатке, где малышам можно стоять. */
  inArea(p: Pt): boolean { return inKidArea(p); }

  /** Лист догрузился — нарисовать тех, кто уже есть. */
  attach(): void {
    if (this.figs.length === this.kids.length || !hasFrame(this.scene, TEX.kids, 0)) return;
    this.figs = this.kids.map((k) => ({
      s: this.scene.add.sprite(k.x, k.y, TEX.kids, 0).setOrigin(0.5, KID_CELL.foot / KID_CELL.h),
      shadow: this.scene.add.image(k.x, k.y, 'shadow').setDepth(DEPTH.pool).setAlpha(0.3).setScale(0.78, 0.46),
    }));
    this.kids.forEach((k, i) => this.draw(k, i));
  }

  hideAll(): void {
    this.gen++;
    for (const f of this.figs) { f.s.destroy(); f.shadow.destroy(); }
    for (const b of this.balls) b.o.destroy();
    this.figs = [];
    this.kids = [];
    this.balls = [];
    this.count = null;
    this.doors.reset();
    this.arrived?.();
    this.arrived = null;
  }

  /** Сразу на площади (перезагрузка ТВ). Тот же состав уже стоит — ничего не трогаем: малыши заняты праздником. */
  placeAll(count: Count): void {
    if (this.visible && this.count && GROUPS.every((g) => this.count![g] === count[g])) return;
    this.build(count);
    for (const k of this.kids) placeKid(k);
    this.kids.forEach((k, i) => this.draw(k, i));
  }

  private build(count: Count): void {
    this.hideAll();
    this.count = { ...count };
    this.kids = makeKids(count);
    this.attach();
  }

  /** Ночь: двери распахиваются одна за другой, малыши высыпают цепочкой и бегут к своим местам, двери закрываются. */
  async runOut(count: Count): Promise<void> {
    this.build(count);
    if (!sum(count)) return;
    const gen = this.gen;
    const here = new Promise<void>((r) => { this.arrived = r; });
    for (let t = 0; t < SHEET_MS && this.figs.length < this.kids.length; t += 100) {
      await wait(this.scene, 100);
      if (gen !== this.gen) return;
      this.attach();
    }
    await Promise.all(GROUPS.map(async (g, i) => {
      const own = this.kids.filter((k) => k.group === g);
      if (!own.length) return;
      await wait(this.scene, i * 140);
      if (gen !== this.gen) return;
      const open = this.doors.open(g);
      await wait(this.scene, 260);
      if (gen !== this.gen) return;
      own.forEach((k, j) => sendKid(k, kidPath(g, k.home), RUN, j * GAP_MS));
      await open;
      await wait(this.scene, own.length * GAP_MS + 450);
      if (gen === this.gen) await this.doors.close(g);
    }));
    await here;
  }

  /** Болеют за своих: прыгают и машут `ms`. */
  cheer(groups: readonly GroupCode[], ms: number): void {
    this.kids.forEach((k, i) => { if (groups.includes(k.group)) cheerKid(k, ms, (i * 137) % 420); });
  }

  /** Волна по площади слева направо. */
  wave(ms = 900): void {
    const xs = this.kids.map((k) => k.x);
    const lo = Math.min(...xs);
    const span = Math.max(1, Math.max(...xs) - lo);
    for (const k of this.kids) cheerKid(k, ms, ((k.x - lo) / span) * 1300);
  }

  /** Салют: стоят и смотрят в небо (и не нагружают самый тяжёлый шаг). */
  still(): void { this.kids.forEach((k, i) => { stillKid(k); this.draw(k, i); }); }

  /** Догонялки взрослых: несколько свободных малышей группы бегут тем же кругом следом. */
  follow(g: GroupCode, ring: readonly Pt[], delay: number): void {
    const own = this.kids.filter((k) => k.group === g && k.out && !k.path.length && !k.act).slice(0, 4);
    this.train(own, ring, delay);
  }

  /** Паровозик: у начала круга — по одному через равные промежутки, в конце — по местам. */
  private train(own: Kid[], ring: readonly Pt[], delay: number): void {
    if (!own.length) return;
    const start = ring[0]!;
    const reach = own.map((k) => (Math.hypot(k.x - start.x, k.y - start.y) / RUN) * 1000);
    const order = own.map((_, i) => i).sort((a, b) => reach[a]! - reach[b]!);
    // самый дальний задаёт начало: никто не ждёт отрицательное время
    const base = Math.max(delay, ...order.map((i, n) => reach[i]! - n * 260));
    order.forEach((i, n) => sendKid(own[i]!, [...ring, own[i]!.home], RUN, base + n * 260 - reach[i]!));
    this.stats.train++;
  }

  /** `party` — праздник идёт и сцен нет: малыши придумывают себе дела. */
  update(dt: number, party: boolean): void {
    if (!this.kids.length) return;
    this.kids.forEach((k, i) => { if (stepKid(k, dt)) this.draw(k, i); });
    if (this.arrived && this.kids.every((k) => k.out && !k.path.length)) { this.arrived(); this.arrived = null; }
    this.fly(dt);
    if (!party) return;
    this.deedIn -= dt;
    if (this.deedIn > 0) return;
    this.deedIn = this.weather.low ? DEED_MS.low : DEED_MS.normal;
    this.play();
  }

  private play(): void {
    if (Math.random() < 0.35) {
      const idle = this.kids.filter((k) => k.out && !k.path.length && !k.act);
      const k = idle[Math.floor(Math.random() * idle.length)];
      if (k) { if (Math.random() < 0.5) poseKid(k, KID_POSE.wave, 1100); else cheerKid(k, 840, 0); this.stats.wave++; }
      return;
    }
    const d = nextDeed(Math.random, this.kids);
    if (!d) return;
    if (d.kind === 'roam') { sendKid(this.kids[d.kid]!, [d.to], ROAM, 0); this.stats.roam++; return; }
    if (d.kind === 'snowball') { if (this.balls.length < BALLS) this.throwBall(this.kids[d.a]!, this.kids[d.b]!); return; }
    const own = d.kids.map((i) => this.kids[i]!);
    const loop = chaseLoop();
    const lead = own[0]!;
    const at = loop.reduce((best, p, i) => (Math.hypot(p.x - lead.x, p.y - lead.y) < Math.hypot(loop[best]!.x - lead.x, loop[best]!.y - lead.y) ? i : best), 0);
    this.train(own, [...loop.slice(at), ...loop.slice(0, at), loop[at]!], 0);
  }

  private throwBall(a: Kid, b: Kid): void {
    a.dir = b.x >= a.x ? 1 : -1;
    b.dir = b.x >= a.x ? -1 : 1;
    poseKid(a, KID_POSE.throw, 620);
    poseKid(b, KID_POSE.stand, 1400);
    const from = { x: a.x + a.dir * 24, y: a.y - 80 };
    const o = this.scene.add.circle(from.x, from.y, 9, 0xffffff).setStrokeStyle(2, 0xbcd2ea).setDepth(DEPTH.fx).setVisible(false);
    this.balls.push({ o, from, to: b, t: -380, ms: 420 + Math.hypot(b.x - a.x, b.y - a.y) * 0.4 });
    this.stats.snowball++;
  }

  private fly(dt: number): void {
    if (!this.balls.length) return;
    this.balls = this.balls.filter((b) => {
      b.t += dt;
      if (b.t < 0) return true;
      const k = Math.min(1, b.t / b.ms);
      const e = { x: b.to.x, y: b.to.y - 60 };
      b.o.setVisible(true).setPosition(b.from.x + (e.x - b.from.x) * k, b.from.y + (e.y - b.from.y) * k - Math.sin(Math.PI * k) * 80);
      if (k < 1) return true;
      b.o.destroy();
      this.weather.puff(e.x, e.y, 6, 40, 24);
      if (!b.to.path.length) cheerKid(b.to, 840, 0);
      return false;
    });
  }

  private draw(k: Kid, i: number): void {
    const f = this.figs[i];
    if (!f) return;
    f.s.setVisible(k.out);
    f.shadow.setVisible(k.out);
    if (!k.out) return;
    f.s.setPosition(k.x, k.y - k.lift).setDepth(k.y).setScale(k.size).setFlipX(k.dir < 0).setFrame(GROUPS.indexOf(k.group) * KID_CELL.cols + k.pose);
    f.shadow.setPosition(k.x, k.y - 2);
  }
}
