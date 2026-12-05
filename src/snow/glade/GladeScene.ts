import * as Phaser from 'phaser';
import { sackStage, type CandyEvent } from '@/engine/snow';
import { GROUPS, type GroupCode } from '@/engine/types';
import { SACK_CELL, SNOW_ART, SNOW_CELL, SNOW_POSE } from '../art';
import { figureHeight, figureWidth, GLADE_SPOTS, sackBottom, sackOffset, sackSize, spotScale } from '../layout';
import type { GladeView } from '../view';
import { candyStep, fallDeadlineMs, fallPlan, fallShown, fallUpdate } from './fall';

/** Активных тел Matter не больше — следующая конфета ждёт. */
const MAX_BODIES = 40;
const SWEETS = 12;
/** Сторона кадра конфеты в атласе: круг тела задаём в пикселях кадра, `setDisplaySize` масштабирует его вместе с картинкой. */
const SWEET_PX = 64;
/** Горка рассчитана на самый большой мешок: текстура меняется только при раскладке (resize её очищает). */
const PILE_FOR = 130;
const FLAKES = 40;

interface Candy {
  img: Phaser.Physics.Matter.Image;
  born: number;
  hitAt: number | null;
}

interface Fall {
  queue: number;
  timer: Phaser.Time.TimerEvent | null;
  /** Жёсткий конец: что бы ни случилось с телами, праздник кончается и число встаёт на цель. */
  deadline: Phaser.Time.TimerEvent | null;
  from: number;
  to: number;
  hits: number;
  total: number;
  candies: Candy[];
}

interface Spot {
  g: GroupCode;
  mascot: Phaser.GameObjects.Sprite;
  sack: Phaser.GameObjects.Sprite;
  pile: Phaser.GameObjects.RenderTexture;
  num: Phaser.GameObjects.Text;
  plate: Phaser.GameObjects.Text;
  sad: Phaser.GameObjects.Text;
  oval: Phaser.GameObjects.Ellipse;
  jingle: Phaser.GameObjects.Text;
  bowl: MatterJS.BodyType[];
  /** Пол чаши: попадание считается, когда конфета до него долетела. */
  floorY: number;
  mouthX: number;
  mouthW: number;
  /** Толщина стенок чаши. */
  wallT: number;
  sackW: number;
  shown: number | null;
  target: number | null;
  own: boolean;
  fall: Fall | null;
  hop: Phaser.Tweens.Tween | null;
}

const FONT = "'Nunito Variable', sans-serif";
const numText = (n: number | null) => (n === null ? '—' : String(n));

/**
 * Поляна Снегурочек: фон, шестеро в кругу, мешки с числами, таблички, лёгкий снег. Начисление от платёжки РГ —
 * конфеты по `fallPlan` падают телами Matter в чашу над горлом мешка, каждое попадание прибавляет к числу.
 */
export class GladeScene extends Phaser.Scene {
  private spots = {} as Record<GroupCode, Spot>;
  private bg!: Phaser.GameObjects.Image;
  private flakes: Phaser.GameObjects.Arc[] = [];
  private view: GladeView | null = null;
  private ready = false;
  /** Сколько раз сцена обновилась — для замера частоты (tools/perf-snow.mjs). */
  frames = 0;
  /** Конфеты, вылетевшие из чаши мимо мешка, — для проверок. */
  private spilled = 0;

  constructor(private readonly host: HTMLElement, private readonly onReady: () => void, private readonly onError: (e: Error) => void) {
    super({ key: 'glade' });
  }

  preload(): void {
    this.load.on('loaderror', (file: Phaser.Loader.File) => this.onError(new Error(`картинка поляны: ${file.key}`)));
    this.load.image('glade', SNOW_ART.glade);
    for (const g of GROUPS) this.load.spritesheet(`m-${g}`, SNOW_ART.mascots[g], { frameWidth: SNOW_CELL.w, frameHeight: SNOW_CELL.h });
    this.load.spritesheet('sack', SNOW_ART.sack, { frameWidth: SACK_CELL.w, frameHeight: SACK_CELL.h });
    this.load.atlas('sweets', SNOW_ART.sweets.image, SNOW_ART.sweets.frames);
  }

  create(): void {
    this.bg = this.add.image(0, 0, 'glade').setOrigin(0.5).setDepth(0);
    for (const g of GROUPS) {
      const spot = GLADE_SPOTS[g];
      const depth = 10 + spot.y;
      this.spots[g] = {
        g,
        oval: this.add.ellipse(0, 0, 10, 4, 0xf5c451, 0.45).setDepth(depth - 0.3).setVisible(false),
        sack: this.add.sprite(0, 0, 'sack', 0).setOrigin(0.5, 1).setDepth(depth - 0.2),
        pile: this.add.renderTexture(0, 0, 8, 8).setOrigin(0.5, 1).setDepth(depth - 0.1),
        mascot: this.add.sprite(0, 0, `m-${g}`, SNOW_POSE.stand).setOrigin(0.5, SNOW_CELL.foot / SNOW_CELL.h).setFlipX(spot.right).setDepth(depth),
        num: this.add.text(0, 0, '', { fontFamily: FONT, fontStyle: '900', color: '#4a2a0c' }).setOrigin(0.5).setDepth(depth + 0.1),
        plate: this.add.text(0, 0, '', { fontFamily: FONT, fontStyle: '800', color: '#fff3dc', backgroundColor: '#2a2f6bdd', padding: { x: 6, y: 2 } }).setOrigin(0.5, 0).setDepth(depth + 0.2),
        sad: this.add.text(0, 0, 'Пусто, грустно', { fontFamily: FONT, fontStyle: '800', color: '#5b6aa6' }).setOrigin(0.5, 0).setDepth(depth + 0.2).setVisible(false),
        jingle: this.add.text(0, 0, 'Полный Jingle Bells', { fontFamily: 'Marmelad, serif', color: '#ffe27a', stroke: '#2a1a08', strokeThickness: 4 }).setOrigin(0.5, 1).setDepth(200).setVisible(false),
        bowl: [], floorY: 0, mouthX: 0, mouthW: 0, wallT: 0, sackW: 0, shown: null, target: null, own: false, fall: null, hop: null,
      };
    }
    for (let i = 0; i < FLAKES; i++) this.flakes.push(this.add.circle(0, 0, 2, 0xeef3ff, 0.8).setDepth(150));
    this.scale.on('resize', () => this.layout());
    this.game.events.on(Phaser.Core.Events.VISIBLE, () => this.settleAll());
    this.layout();
    this.ready = true;
    if (this.view) this.apply(this.view, []);
    this.onReady();
  }

  /** Сотая ширины кадра. */
  private get cqw(): number {
    return this.scale.width / 100;
  }

  private layout(): void {
    const { width: W, height: H } = this.scale;
    const cover = Math.max(W / this.bg.width, H / this.bg.height);
    this.bg.setPosition(W / 2, H / 2).setScale(cover);
    this.flakes.forEach((f, i) => f.setPosition(((i * 37 + 11) % 100) * W / 100, ((i * 53 + 7) % 100) * H / 100).setRadius(Math.max(1.5, this.cqw * 0.18)));
    for (const g of GROUPS) {
      const p = this.spots[g];
      const maxW = sackSize(PILE_FOR, GLADE_SPOTS[g].y, false).w * this.cqw;
      p.pile.resize(Math.ceil(maxW * 0.8), Math.ceil(maxW * 0.5) + Math.ceil(this.candyR() * 2));
      this.placeSpot(g);
    }
  }

  /** Радиус тела конфеты в пикселях кадра поляны. */
  private candyR(): number {
    return Math.max(5, this.cqw * 0.8);
  }

  /** Фигура, табличка, мешок и чаша одной группы по раскладке мокапа v4. */
  private placeSpot(g: GroupCode): void {
    const p = this.spots[g];
    const spot = GLADE_SPOTS[g];
    const c = this.cqw;
    const x = spot.x * this.scale.width / 100;
    const y = spot.y * this.scale.height / 100;
    const s = spotScale(spot.y);
    const figH = figureHeight(spot.y, false) * c;
    p.mascot.setPosition(x, y).setScale(figH / SNOW_CELL.tall);
    const half = figureWidth(spot.y, false) * c / 2;
    p.oval.setPosition(x, y + 0.2 * c).setSize(half * 3, 2.8 * c);
    p.plate.setPosition(x, y + 0.8 * c).setFontSize(Math.max(10, 1.35 * c));
    p.sad.setPosition(x, y + 0.8 * c + p.plate.height + 0.2 * c).setFontSize(Math.max(9, 1.25 * c));
    const w = sackSize(p.target, spot.y, false).w * c;
    const left = spot.right ? x + half + sackOffset(w) + w * 0.48 : x - half + sackOffset(w);
    const cx = left + w / 2;
    const bottom = y - sackBottom(spot.y) * c;
    p.sackW = w;
    p.sack.setPosition(cx, bottom).setDisplaySize(w, w * SACK_CELL.h / SACK_CELL.w);
    p.num.setPosition(cx, bottom - w * 0.38).setFontSize(Math.max(10, 1.6 * s * c));
    p.jingle.setPosition(cx, bottom - w * 1.25).setFontSize(Math.max(12, 1.7 * c));
    p.mouthX = cx;
    p.mouthW = w * 0.5;
    p.floorY = bottom - w * 0.45;
    // низ горки чуть ниже пола чаши: конфета, лежащая на полу, впечатывается целиком
    p.pile.setPosition(cx, p.floorY + this.candyR());
    for (const b of p.bowl) this.matter.world.remove(b);
    const t = Math.max(4, w * 0.06);
    p.wallT = t;
    // стенки выше точки появления конфет, дно толще: быстрая конфета не проскакивает и не вылетает через край
    const wallH = w * 1.25;
    const floorT = Math.max(8, w * 0.15);
    p.bowl = [
      this.matter.add.rectangle(cx, p.floorY + floorT / 2, p.mouthW + t * 2, floorT, { isStatic: true }),
      this.matter.add.rectangle(cx - p.mouthW / 2 - t / 2, p.floorY - wallH / 2, t, wallH, { isStatic: true }),
      this.matter.add.rectangle(cx + p.mouthW / 2 + t / 2, p.floorY - wallH / 2, t, wallH, { isStatic: true }),
    ];
  }

  /** Новые числа и мешки; события — падение конфет. Во сне и в скрытой вкладке — молча. */
  apply(v: GladeView, events: CandyEvent[]): void {
    this.view = v;
    if (!this.ready) return;
    const quiet = !this.game.loop.running || document.visibilityState !== 'visible';
    const byGroup = new Map(quiet ? [] : events.map((e) => [e.group, e]));
    for (const gv of v.groups) {
      const p = this.spots[gv.group];
      p.own = gv.own;
      p.oval.setVisible(gv.own);
      p.plate.setText(gv.title).setColor(gv.own ? '#3a2208' : '#fff3dc').setBackgroundColor(gv.own ? '#f5c451' : '#2a2f6bdd');
      const e = byGroup.get(gv.group);
      if (e && gv.candies !== null) {
        this.finishFall(p);
        p.target = gv.candies;
        this.startFall(p, e.from, gv.candies);
      } else if (p.fall && gv.candies !== null && fallUpdate(p.fall.to, gv.candies) === 'retarget') {
        p.fall.to = gv.candies;
        p.target = gv.candies;
      } else {
        // платёжку сняли во время падения (или плана больше нет) — праздник кончается сразу, число как в карточке
        this.finishFall(p);
        if ((gv.candies ?? 0) < (p.shown ?? 0)) {
          p.pile.clear();
          p.pile.render();
        }
        p.target = gv.candies;
        this.show(p, gv.candies);
      }
      this.placeSpot(gv.group);
    }
    this.publish();
  }

  private show(p: Spot, n: number | null): void {
    p.shown = n;
    p.num.setText(numText(n));
    p.sad.setVisible(n === 0);
    p.sack.setFrame(sackStage(n));
  }

  private startFall(p: Spot, from: number, to: number): void {
    const plan = fallPlan(to - from);
    this.show(p, from);
    p.jingle.setVisible(true);
    p.mascot.setFrame(SNOW_POSE.joy);
    p.hop = this.tweens.add({ targets: p.mascot, y: p.mascot.y - this.cqw * 0.8, yoyo: true, duration: 220, repeat: 3 });
    const fall: Fall = { queue: plan.count, timer: null, deadline: null, from, to, hits: 0, total: plan.count, candies: [] };
    p.fall = fall;
    fall.deadline = this.time.delayedCall(fallDeadlineMs(to - from), () => {
      if (p.fall !== fall) return;
      this.finishFall(p);
      this.publish();
    });
    fall.timer = this.time.addEvent({
      delay: plan.intervalMs, loop: true,
      callback: () => {
        if (fall.queue <= 0) return;
        if (this.bodies() >= MAX_BODIES) return;
        const r = this.candyR();
        const x = p.mouthX + (Math.random() - 0.5) * p.mouthW * 0.6;
        const y = p.floorY - p.sackW * 1.1;
        // место появления занято предыдущей конфетой — ждём такт: наложенные тела Matter расталкивает рывком через край
        if (fall.candies.some((c) => Math.hypot(c.img.x - x, c.img.y - y) < r * 2.2)) return;
        fall.queue--;
        const img = this.matter.add.image(x, y, 'sweets', `sweet-${Math.floor(Math.random() * SWEETS)}`, {
          shape: { type: 'circle', radius: SWEET_PX / 2.2 }, restitution: 0.25, friction: 0.2, frictionAir: 0.01,
        });
        // картинка 2,2r, тело после масштаба — ровно r
        img.setDisplaySize(r * 2.2, r * 2.2).setDepth(p.sack.depth + 0.15).setVelocity(0, 4);
        fall.candies.push({ img, born: this.game.loop.time, hitAt: null });
      },
    });
  }

  /** Попадания, осадка в горку, конец падения. */
  update(time: number): void {
    this.frames++;
    for (const f of this.flakes) {
      f.y += this.cqw * 0.06;
      if (f.y > this.scale.height) f.y = -4;
    }
    let changed = false;
    for (const g of GROUPS) {
      const p = this.spots[g];
      const fall = p.fall;
      if (!fall) continue;
      for (const c of [...fall.candies]) {
        const body = c.img.body as MatterJS.BodyType | null;
        const step = candyStep({ born: c.born, hitAt: c.hitAt, sleeping: !!body?.isSleeping, below: c.img.y >= p.floorY - p.sackW * 0.12 }, time);
        if (step.hit) {
          if (Math.abs(c.img.x - p.mouthX) > p.mouthW / 2 + p.wallT) this.spilled++;
          c.hitAt = time;
          fall.hits++;
          this.show(p, fallShown(fall.from, fall.to, fall.hits, fall.total));
          changed = true;
        }
        if (step.stamp) this.stamp(p, c);
      }
      if (fall.queue === 0 && fall.candies.length === 0) {
        this.finishFall(p);
        changed = true;
      }
    }
    if (changed) this.publish();
  }

  /** Конфета впечатывается в горку мешка, тело убирается. */
  private stamp(p: Spot, c: Candy): void {
    const fall = p.fall;
    if (fall) fall.candies.splice(fall.candies.indexOf(c), 1);
    const px = c.img.x - (p.pile.x - p.pile.width / 2);
    const py = c.img.y - (p.pile.y - p.pile.height);
    p.pile.stamp('sweets', c.img.frame.name, px, py, { scale: c.img.scaleX, rotation: c.img.rotation });
    p.pile.render();
    c.img.destroy();
  }

  /** Довести падение сразу: число — цель, тела убраны, праздник окончен. */
  private finishFall(p: Spot): void {
    const fall = p.fall;
    if (!fall) return;
    fall.timer?.remove();
    fall.deadline?.remove();
    for (const c of fall.candies) c.img.destroy();
    p.fall = null;
    p.hop?.stop();
    p.hop = null;
    p.jingle.setVisible(false);
    p.mascot.setFrame(SNOW_POSE.stand);
    this.show(p, fall.to);
    this.placeSpot(p.g);
  }

  /** После скрытой вкладки или сна — без догоняющей симуляции. */
  settleAll(): void {
    if (!this.ready) return;
    for (const g of GROUPS) this.finishFall(this.spots[g]);
    if (this.view) this.apply(this.view, []);
  }

  private bodies(): number {
    let n = 0;
    for (const g of GROUPS) n += this.spots[g].fall?.candies.length ?? 0;
    return n;
  }

  /** Показанные числа и активные тела — для проверок. */
  private publish(): void {
    this.host.dataset.numbers = GROUPS.map((g) => `${g}:${this.spots[g].shown === null ? '-' : this.spots[g].shown}`).join(',');
    this.host.dataset.bodies = String(this.bodies());
    this.host.dataset.falling = GROUPS.filter((g) => this.spots[g].fall).join(',');
    this.host.dataset.spilled = String(this.spilled);
  }
}
