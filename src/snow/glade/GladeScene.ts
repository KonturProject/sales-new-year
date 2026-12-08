import * as Phaser from 'phaser';
import { sackStage, type CandyEvent } from '@/engine/snow';
import { GROUPS, type GroupCode } from '@/engine/types';
import { SACK_CELL, SNOW_ART, SNOW_CELL, SNOW_POSE } from '../art';
import { figureHeight, figureWidth, GLADE_SPOTS, GLADE_STAGE, sackBottom, sackOffset, sackSize, spotScale } from '../layout';
import type { FinalView, GladeGroupView, GladeView } from '../view';
import { CAM_MS, CLOSEUP_ZOOM, closeupCenter, inFrame } from './camera';
import { enqueue, nextShot, NO_CLOSEUPS, syncWaiting, type Closeups, type Shot } from './closeup';
import { BREATH, breathScale } from './breath';
import { DANCE_OF, danceBeatMs, danceSteps, type Dance, type Move } from './dance';
import { finalSteps, type FinalStep } from './final';
import { candyStep, fallDeadlineMs, fallPlan, fallShown, fallUpdate, HURRY_MAX, HURRY_MS, hurryFall } from './fall';
import type { SnowSound } from '../sound/engine';
import { TRACKS } from '../sound/tracks';
import { PLATE, plateCanvas } from './plate';
import type { Line, LineRole } from '../lines/lines';
import { pickLine, RECENT, thresholdOf, type LineFacts } from '../lines/pick';

/** Активных тел Matter не больше — следующая конфета ждёт. */
const MAX_BODIES = 40;
const SWEETS = 12;
/** Сторона кадра конфеты в атласе: круг тела задаём в пикселях кадра, `setDisplaySize` масштабирует его вместе с картинкой. */
const SWEET_PX = 64;
/** Горка рассчитана на самый большой мешок: текстура меняется только при раскладке (resize её очищает). */
const PILE_FOR = 130;
const FLAKES = 40;
/**
 * Растворение прежней позы поверх новой: за сколько мс, с какой прозрачности начинает призрак и как тает.
 * В покое позы почти совпадают — медленно и целиком; в танце позы разные — призрак слабее и уходит быстро,
 * иначе две головы видны дольше кадра.
 */
interface Fade { ms: number; alpha: number; ease: string }
const FADE = {
  idle: { ms: 320, alpha: 1, ease: 'Sine.easeInOut' },
  react: { ms: 150, alpha: 0.8, ease: 'Quad.easeOut' },
  dance: { ms: 70, alpha: 0.5, ease: 'Quad.easeOut' },
} as const satisfies Record<string, Fade>;
/** Разворот в танце: фигура сужается в профиль, на середине — поза в другую сторону; не дольше `share` шага. */
const TURN = { ms: 200, narrow: 0.2, share: 0.7 } as const;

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
  /** Досыпается быстро (своя платёжка ждёт за чужим крупным планом). */
  hurried: boolean;
}

interface Spot {
  g: GroupCode;
  mascot: Phaser.GameObjects.Sprite;
  /** Прежняя поза поверх новой тает за доли секунды: смена кадра без рывка. Ходит за фигурой каждый кадр. */
  ghost: Phaser.GameObjects.Sprite;
  ghostFade: Phaser.Tweens.Tween | null;
  /** Обычный масштаб фигуры (раскладка) и сила дыхания 0…1: после танца дыхание набирает силу плавно. */
  base: number;
  breath: number;
  sack: Phaser.GameObjects.Sprite;
  pile: Phaser.GameObjects.RenderTexture;
  num: Phaser.GameObjects.Text;
  /** Табличка «СР1 · Лев» — картинка с холста (`plate.ts`); `plateSig` — с чем нарисована, `plateKey` — её текстура. */
  plate: Phaser.GameObjects.Image;
  title: string;
  plateSig: string;
  plateKey: string | null;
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
  /** Танец в крупном плане (часть 4а). */
  dance: DanceRun | null;
  /** Соседка радуется танцующей 0,6 с. */
  react: Phaser.Time.TimerEvent | null;
}

/** Идущий танец группы: часть, её начало по часам сцены, текущий кадр расписания `danceSteps`. */
interface DanceRun {
  steps: Dance;
  part: 'intro' | 'loop' | 'outro';
  t0: number;
  /** Начало длится до первой доли после `steps.introMs`: середина вступает в такт песни. */
  introMs: number;
  idx: number;
  tween: Phaser.Tweens.Tween | null;
  /** Идущий разворот (отражение позы) — сужение и раскрытие по ширине. */
  turn: Phaser.Tweens.Tween | null;
}

/** Идущий финал недели: таймеры шагов, твины и временные картинки (корона, вылетающие конфеты, «Фух!»). */
interface Final {
  view: FinalView;
  done: () => void;
  timers: Phaser.Time.TimerEvent[];
  tweens: Phaser.Tweens.Tween[];
  bits: Phaser.GameObjects.GameObject[];
}

/** Идущий крупный план (спека части 4, раздел 4): подъезд, падение, концовка. `hurry` — досыпать быстро, без концовки. */
interface ShotRun {
  group: GroupCode;
  phase: 'approach' | 'fall' | 'outro';
  timer: Phaser.Time.TimerEvent | null;
  /** Своя платёжка ждёт: к этому времени сцены (мс) крупный план должен кончиться — не позже 1,5 с после её прихода. */
  hurryBy: number | null;
}

/** Облачко реплики над головой говорящей (спека части 4, раздел 9). */
interface Bubble {
  g: GroupCode;
  id: number;
  gfx: Phaser.GameObjects.Graphics;
  text: Phaser.GameObjects.Text;
  timer: Phaser.Time.TimerEvent | null;
  fade: Phaser.Tweens.Tween | null;
  /** С какими размерами и местом облачко нарисовано: перерисовка — только когда изменились. */
  sig: string;
}

/** Облачко висит 3,5 с: появляется за 150 мс, исчезает за 250. */
const LINE_MS = 3500;
const LINE_IN_MS = 150;
const LINE_OUT_MS = 250;
/** Реплика начисления — не чаще раза в 20 с. */
const CHARGE_GAP_MS = 20_000;
/** Пауза между репликами диалога начала дня. */
const DIALOG_GAP_MS = 300;
/** Тишина — 3–5 минут без событий. */
const QUIET_MIN_MS = 180_000;
const QUIET_MAX_MS = 300_000;
const LEVELS = [[90, 'near'], [100, 'plan'], [150, 'over']] as const;
/** Место над головой под облачко в две строки с хвостиком — в сотых ширины кадра. */
const BUBBLE_ROOM = 7;

const clampTo = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const shuffled = <T>(a: readonly T[]): T[] => {
  const r = [...a];
  for (let i = r.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [r[i], r[j]] = [r[j], r[i]];
  }
  return r;
};

/** Пустой осевший мешок после «Фух!» (кадр 5 листа мешка). */
const SACK_EMPTY = 5;
const PHEW_TITLE = 'Фух! На этой неделе я поработала на максимум!';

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
  /** Размер кадра, под который расставлена сцена (0 — ещё не расставлена). */
  private laidW = 0;
  private laidH = 0;
  private view: GladeView | null = null;
  private ready = false;
  /** Сколько раз сцена обновилась — для замера частоты (tools/perf-snow.mjs). */
  frames = 0;
  private plateGen = 0;
  /** Конфеты, вылетевшие из чаши мимо мешка, — для проверок. */
  private spilled = 0;
  private final: Final | null = null;
  private queuedFinal: { f: FinalView; done: () => void } | null = null;
  private banner!: Phaser.GameObjects.Text;
  /** Очередь крупных планов и идущий; своя группа кабинета — первой (страница руководства — по порядку прихода). */
  private closeups: Closeups = NO_CLOSEUPS;
  private shot: ShotRun | null = null;
  /** Поляна видна (не прокручена с глаз): новый крупный план начинается только тогда. */
  private inView = true;
  private camSig = '';
  private danceSig = '';
  /** Такт покоя (раз в секунду), как у миниатюры. */
  private ticks = 0;
  /** Чья песня сейчас звучит из сцены (крупный план или награждение). */
  private songOf: GroupCode | null = null;
  /** Облачко реплики: на поляне одно (часть 4б). */
  private bubble: Bubble | null = null;
  /** Следующая реплика диалога начала дня. */
  private dialog: Phaser.Time.TimerEvent | null = null;
  /** Диалог дня попросили, он ещё не начался: ждёт, когда поляна свободна (после финала, крупных планов). */
  private greetPending = false;
  /** Последние реплики — не повторяются. */
  private recent: number[] = [];
  /** Время сцены последней реплики начисления. */
  private lastCharge = -Infinity;
  /** Прежнее значение `lastCharge` и крупный план, в котором его сдвинули: если своя платёжка обрывает этот чужой
   * крупный план, его реплика не считается — у своей будет своя. */
  private chargePrev = -Infinity;
  private chargeShot: ShotRun | null = null;
  /** Пороги 90 / 100 / 150 %, уже прозвучавшие: `неделя:группа:порог`. */
  private reached = new Set<string>();
  /** Для проверок: тишина через столько мс вместо случайных 3–5 минут. */
  quietMs: number | null = null;
  /** Сколько ещё мс покоя до реплики тишины; считается тактами покоя — во сне и в скрытой вкладке стоит. */
  private quietLeft = QUIET_MIN_MS;
  /** События, пришедшие во время награждения и «Фух!»: встают в очередь после финала (спека части 4, раздел 5, п. 6). */
  private finalEvents: CandyEvent[] = [];
  /** Идёт общее падение после финала: очередь ждёт его конца (своя платёжка — нет). */
  private holdQueue = false;

  constructor(
    private readonly host: HTMLElement,
    private readonly onReady: () => void,
    private readonly onError: (e: Error) => void,
    private readonly music: SnowSound | null = null,
  ) {
    super({ key: 'glade' });
  }

  preload(): void {
    this.load.on('loaderror', (file: Phaser.Loader.File) => this.onError(new Error(`картинка поляны: ${file.key}`)));
    this.load.image('glade', SNOW_ART.glade);
    for (const g of GROUPS) this.load.spritesheet(`m-${g}`, SNOW_ART.mascots[g], { frameWidth: SNOW_CELL.w, frameHeight: SNOW_CELL.h });
    this.load.spritesheet('sack', SNOW_ART.sack, { frameWidth: SACK_CELL.w, frameHeight: SACK_CELL.h });
    this.load.atlas('sweets', SNOW_ART.sweets.image, SNOW_ART.sweets.frames);
    this.load.image('crown', SNOW_ART.crown);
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
        ghost: this.add.sprite(0, 0, `m-${g}`, SNOW_POSE.stand).setOrigin(0.5, SNOW_CELL.foot / SNOW_CELL.h).setVisible(false),
        ghostFade: null, base: 1, breath: 0,
        num: this.add.text(0, 0, '', { fontFamily: FONT, fontStyle: '900', color: '#4a2a0c' }).setOrigin(0.5).setDepth(depth + 0.1),
        plate: this.add.image(0, 0, '__DEFAULT').setOrigin(0.5, 0).setDepth(depth + 0.2),
        title: '', plateSig: '', plateKey: null,
        sad: this.add.text(0, 0, 'Пусто, грустно', { fontFamily: FONT, fontStyle: '800', color: '#5b6aa6' }).setOrigin(0.5, 0).setDepth(depth + 0.2).setVisible(false),
        jingle: this.add.text(0, 0, 'Полный Jingle Bells', { fontFamily: 'Marmelad, serif', color: '#ffe27a', stroke: '#2a1a08', strokeThickness: 4 }).setOrigin(0.5, 1).setDepth(200).setVisible(false),
        bowl: [], floorY: 0, mouthX: 0, mouthW: 0, wallT: 0, sackW: 0, shown: null, target: null, own: false, fall: null, hop: null, dance: null, react: null,
      };
    }
    for (let i = 0; i < FLAKES; i++) this.flakes.push(this.add.circle(0, 0, 2, 0xeef3ff, 0.8).setDepth(150));
    this.banner = this.add.text(0, 0, '', { fontFamily: 'Marmelad, serif', color: '#ffe27a', stroke: '#2a1a08', strokeThickness: 5, align: 'center' })
      .setOrigin(0.5, 0).setDepth(220).setVisible(false);
    // Phaser шлёт resize и когда холст лишь сдвинулся (прокрутка страницы кабинета): перестраиваем только при новом размере
    this.scale.on('resize', () => {
      if (this.scale.width !== this.laidW || this.scale.height !== this.laidH) this.layout();
    });
    this.game.events.on(Phaser.Core.Events.VISIBLE, () => this.settleAll());
    this.time.addEvent({ delay: 1000, loop: true, callback: () => this.idleTick() });
    this.layout();
    // Marmelad приходит по требованию: когда загрузится — таблички перерисовать его буквами
    void document.fonts?.load(`800 20px ${FONT}`);
    void document.fonts?.load(`20px ${PLATE.font}`).then(() => {
      if (!this.sys?.game) return;
      for (const g of GROUPS) {
        this.spots[g].plateSig = '';
        this.paintPlate(this.spots[g]);
      }
    });
    this.ready = true;
    if (this.view) this.apply(this.view, []);
    if (this.queuedFinal) this.playFinal(this.queuedFinal.f, this.queuedFinal.done);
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
    // снег не начинает падать заново: при новом размере снежинки сдвигаются пропорционально
    this.flakes.forEach((f, i) => {
      if (this.laidW) f.setPosition(f.x * W / this.laidW, f.y * H / this.laidH);
      else f.setPosition(((i * 37 + 11) % 100) * W / 100, ((i * 53 + 7) % 100) * H / 100);
      f.setRadius(Math.max(1.5, this.cqw * 0.18));
    });
    this.laidW = W;
    this.laidH = H;
    this.cameras.main.setBounds(0, 0, W, H);
    this.banner.setPosition(W / 2, H * 0.1).setFontSize(Math.max(14, 2.4 * this.cqw)).setWordWrapWidth(W * 0.8);
    if (this.bubble) {
      this.bubble.text.setFontSize(Math.max(12, 1.5 * this.cqw)).setWordWrapWidth(20 * this.cqw);
      this.bubble.sig = '';
    }
    for (const g of GROUPS) {
      const p = this.spots[g];
      const maxW = sackSize(PILE_FOR, GLADE_SPOTS[g].y, false).w * this.cqw;
      p.pile.resize(Math.ceil(maxW * 0.8), Math.ceil(maxW * 0.5) + Math.ceil(this.candyR() * 2));
      this.placeSpot(g);
    }
    // новый размер посреди крупного плана: та же группа в кадре, без рывка и без края фона
    const cam = this.cameras.main;
    if (this.shot) {
      cam.panEffect.reset();
      cam.zoomEffect.reset();
      const c = this.shotCenter(this.shot.group);
      cam.setZoom(CLOSEUP_ZOOM).centerOn(c.x, c.y);
    } else if (cam.zoom !== 1) {
      cam.panEffect.reset();
      cam.zoomEffect.reset();
      cam.setZoom(1).centerOn(W / 2, H / 2);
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
    // танцующую ведут твины от её места: перестановка по опросу не дёргает её назад
    if (!p.dance) p.mascot.setPosition(x, y);
    // опрос перестраивает места каждый раз: дышащую не сбиваем — масштаб с дыханием поставит следующий кадр
    p.base = figH / SNOW_CELL.tall;
    if (p.breath === 0) p.mascot.setScale(p.base);
    const half = figureWidth(spot.y, false) * c / 2;
    p.oval.setPosition(x, y + 0.2 * c).setSize(half * 3, 2.8 * c);
    p.plate.setPosition(x, y + 0.8 * c);
    this.paintPlate(p);
    const w = sackSize(p.target, spot.y, false).w * c;
    const left = spot.right ? x + half + sackOffset(w) + w * 0.48 : x - half + sackOffset(w);
    const cx = left + w / 2;
    const bottom = y - sackBottom(spot.y) * c;
    p.sackW = w;
    p.sack.setPosition(cx, bottom).setDisplaySize(w, w * SACK_CELL.h / SACK_CELL.w);
    // «Пусто, грустно» — под самим мешком и наружу, от фигурки: пустой мешок узкий, надпись шире
    p.sad.setOrigin(spot.right ? 0 : 1, 0).setPosition(spot.right ? left : left + w, bottom + 0.1 * c).setFontSize(Math.max(9, 1.25 * c));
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

  /**
   * Новые числа и мешки. События идут в очередь крупных планов (`closeup.ts`): у ждущей группы число на мешке не
   * меняется, пока до неё не доехала камера. Во сне и в скрытой вкладке — молча.
   */
  apply(v: GladeView, events: CandyEvent[]): void {
    this.view = v;
    if (!this.ready) return;
    const quiet = !this.game.loop.running || document.visibilityState !== 'visible';
    // во время финала поляна показывает итог недели; текущий вид и пришедшие события встанут после него
    if (this.final) {
      if (!quiet) this.finalEvents.push(...events);
      return;
    }
    if (!quiet && events.length) this.quietReset();
    const own = v.groups.find((g) => g.own)?.group ?? null;
    // своя платёжка во время общего падения после финала не ждёт его конца
    if (this.holdQueue && !quiet && events.some((e) => e.group === own)) this.holdQueue = false;
    const candies = Object.fromEntries(v.groups.map((g) => [g.group, g.candies])) as Record<GroupCode, number | null>;
    let q = this.closeups;
    for (const e of quiet ? [] : events) {
      const to = candies[e.group];
      if (to === null || to <= e.from) continue;
      const r = enqueue(q, { ...e, to }, own);
      q = r.q;
      if (r.hurry && this.shot) {
        this.shot.hurryBy ??= this.time.now + HURRY_MAX * HURRY_MS;
        if (this.chargeShot === this.shot) {
          this.lastCharge = this.chargePrev;
          this.chargeShot = null;
        }
      }
    }
    q = syncWaiting(q, candies).q;
    this.closeups = q;
    const waiting = new Map(q.waiting.map((w) => [w.group, w]));
    for (const gv of v.groups) {
      const p = this.spots[gv.group];
      this.plateOf(p, gv);
      const w = waiting.get(gv.group);
      const cur = this.shot?.group === gv.group ? q.current : null;
      if (w) {
        // ждёт крупного плана: число — как до начисления; общее падение после финала идёт как раз до него, иное — доводится
        if (p.fall && !(this.holdQueue && p.fall.to <= w.from)) this.finishFall(p);
        p.target = w.from;
        if (!p.fall) this.show(p, w.from);
      } else if (cur) {
        if (fallUpdate(cur.to, gv.candies) === 'finish') {
          // платёжку сняли посреди крупного плана (или плана больше нет) — он кончается сразу, число как в карточке
          this.abortShot();
          if ((gv.candies ?? 0) < (p.shown ?? 0)) {
            p.pile.clear();
            p.pile.render();
          }
          p.target = gv.candies;
          this.show(p, gv.candies);
        } else {
          // новое начисление посреди крупного плана — досыпаем до числа в карточке
          const to = gv.candies!;
          if (to > cur.to && this.shot?.phase !== 'approach') this.speakLevel(gv.group, cur.to, to);
          this.closeups = { ...this.closeups, current: { ...cur, to } };
          if (p.fall) {
            p.fall.to = to;
            p.target = to;
          } else if (this.shot?.phase === 'outro' && to > (p.shown ?? 0)) {
            this.shotFall(p, p.shown ?? 0, to);
          }
        }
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
    if (this.shot?.hurryBy != null) this.hurryShot();
    this.pump();
    this.publish();
  }

  /** Поляна снова видна или прокручена с глаз: новый крупный план начинается только на виду. */
  setInView(on: boolean): void {
    this.inView = on;
    if (on) this.pump();
  }

  /** Радость на общем плане: своя платёжка без целой конфеты (спека части 4, раздел 4). */
  cheer(g: GroupCode): void {
    if (!this.ready || this.final) return;
    const p = this.spots[g];
    if (p.fall || p.dance || this.shot?.group === g) return;
    p.hop?.stop();
    this.setPose(p, SNOW_POSE.joy, p.mascot.flipX, FADE.react);
    const y = GLADE_SPOTS[g].y * this.scale.height / 100;
    p.hop = this.tweens.add({
      targets: p.mascot, y: y - this.cqw * 0.8, yoyo: true, duration: 150, repeat: 1,
      onComplete: () => {
        p.mascot.setY(y);
        this.setPose(p, SNOW_POSE.stand, p.mascot.flipX, FADE.react);
        p.hop = null;
      },
    });
  }

  /** Центр кадра крупного плана группы: фигура, мешок, надпись над ним и место, откуда сыплются конфеты. */
  private shotCenter(g: GroupCode): { x: number; y: number } {
    const p = this.spots[g];
    const figH = figureHeight(GLADE_SPOTS[g].y, false) * this.cqw;
    const top = Math.min(p.floorY - p.sackW * 1.25, p.jingle.y - p.jingle.height);
    const home = { x: GLADE_SPOTS[g].x * this.scale.width / 100, y: GLADE_SPOTS[g].y * this.scale.height / 100 };
    return closeupCenter({ ...home, h: figH }, { x: p.mouthX, top }, this.scale.width, this.scale.height, CLOSEUP_ZOOM);
  }

  /** Нет крупного плана — начать следующий из очереди; очередь пуста — камера на общий план. */
  private pump(): void {
    if (this.shot || !this.ready || this.final || this.holdQueue) return;
    if (this.inView && this.closeups.waiting.length) {
      this.closeups = nextShot(this.closeups);
      this.startShot(this.closeups.current!);
      return;
    }
    this.closeups = { current: null, waiting: this.closeups.waiting };
    const cam = this.cameras.main;
    if (cam.zoom !== 1 && !cam.zoomEffect.isRunning) {
      cam.zoomTo(1, CAM_MS.leave, 'Sine.easeInOut', true);
      cam.pan(this.scale.width / 2, this.scale.height / 2, CAM_MS.leave, 'Sine.easeInOut', true);
    }
  }

  /** Подъезд к группе, потом падение до текущей цели очереди. */
  private startShot(s: Shot): void {
    const p = this.spots[s.group];
    if (p.fall) this.finishFall(p);
    p.target = s.from;
    this.show(p, s.from);
    this.placeSpot(s.group);
    const run: ShotRun = { group: s.group, phase: 'approach', timer: null, hurryBy: null };
    this.shot = run;
    this.hush();
    this.quietReset();
    const c = this.shotCenter(s.group);
    const cam = this.cameras.main;
    cam.pan(c.x, c.y, CAM_MS.approach, 'Sine.easeInOut', true);
    cam.zoomTo(CLOSEUP_ZOOM, CAM_MS.approach, 'Sine.easeInOut', true);
    run.timer = this.time.delayedCall(CAM_MS.approach, () => {
      if (this.shot !== run) return;
      const cur = this.closeups.current;
      if (!cur || cur.group !== s.group) return this.shotDone();
      this.shotFall(p, cur.from, cur.to);
      // своя платёжка уже ждёт: этот крупный план досыпается быстро и без реплики
      if (run.hurryBy === null) this.speakShot(s.group, cur.from, cur.to);
      if (run.hurryBy !== null) this.hurryShot();
    });
    this.publish();
  }

  private shotFall(p: Spot, from: number, to: number): void {
    if (this.shot) {
      // новое начисление в концовке: её таймер больше не кончает крупный план
      this.shot.timer?.remove();
      this.shot.timer = null;
      this.shot.phase = 'fall';
    }
    p.target = to;
    // песня группы — с начала падения; продление на концовке песню не начинает заново
    if (this.songOf !== p.g) {
      this.songOf = p.g;
      this.music?.song(p.g, performance.now());
    }
    this.startFall(p, from, to);
    this.placeSpot(p.g);
  }

  private stopSong(): void {
    if (this.songOf === null) return;
    this.songOf = null;
    this.music?.stop(600);
  }

  /** Своя платёжка ждёт за чужим крупным планом: досыпать за 1,5 с, концовку пропустить. */
  private hurryShot(): void {
    const run = this.shot;
    if (!run || run.hurryBy === null) return;
    if (run.phase === 'outro') return this.shotDone();
    const fall = this.spots[run.group].fall;
    if (run.phase !== 'fall' || !fall || fall.hurried) return;
    fall.hurried = true;
    this.stopSong();
    const h = hurryFall({ queue: fall.queue, total: fall.total });
    fall.queue = h.queue;
    fall.total = h.total;
    fall.timer?.remove();
    fall.timer = this.time.addEvent({ delay: h.intervalMs, loop: true, callback: () => this.dropCandy(this.spots[run.group], fall) });
    fall.deadline?.remove();
    // подъезд к чужой мог съесть часть срока: падение кончается к сроку, число встаёт на цель
    fall.deadline = this.time.delayedCall(Math.max(0, run.hurryBy - this.time.now), () => {
      if (this.spots[run.group].fall !== fall) return;
      this.finishFall(this.spots[run.group]);
      this.publish();
    });
  }

  /** Последняя конфета легла: концовка (или сразу дальше, если своя ждёт). */
  private afterShotFall(): void {
    const run = this.shot;
    if (!run || run.phase !== 'fall') return;
    if (run.hurryBy !== null) return this.shotDone();
    run.phase = 'outro';
    run.timer = this.time.delayedCall(CAM_MS.outro, () => {
      if (this.shot === run) this.shotDone();
    });
  }

  /** Крупный план кончился: камера едет к следующему в очереди или на общий план. */
  private shotDone(): void {
    const run = this.shot;
    run?.timer?.remove();
    this.shot = null;
    this.stopSong();
    this.quietReset();
    this.closeups = { current: null, waiting: this.closeups.waiting };
    this.pump();
    this.publish();
  }

  /** Число группы стало меньше начала крупного плана (платёжку убрали): крупный план кончается сразу. */
  private abortShot(): void {
    const run = this.shot;
    if (!run) return;
    run.timer?.remove();
    this.shot = null;
    this.finishFall(this.spots[run.group]);
    this.stopDance(this.spots[run.group]);
    this.stopSong();
    this.closeups = { current: null, waiting: this.closeups.waiting };
  }

  /** Очередь пуста, крупного плана нет, камера сразу на общем плане (свернули, вкладка скрыта, финал). */
  private resetShots(): void {
    this.shot?.timer?.remove();
    this.shot = null;
    this.closeups = NO_CLOSEUPS;
    this.finalEvents = [];
    this.holdQueue = false;
    this.stopSong();
    for (const g of GROUPS) this.calm(this.spots[g]);
    const cam = this.cameras.main;
    cam.panEffect.reset();
    cam.zoomEffect.reset();
    cam.setZoom(1).centerOn(this.scale.width / 2, this.scale.height / 2);
  }

  private plateOf(p: Spot, gv: GladeGroupView): void {
    p.own = gv.own;
    p.oval.setVisible(gv.own);
    p.title = gv.title;
    this.paintPlate(p);
  }

  /** Перерисовать табличку, если сменились надпись, «своя» или размер кадра; прежняя текстура удаляется. */
  private paintPlate(p: Spot): void {
    const fs = Math.max(10, 1.35 * this.cqw);
    const sig = `${p.title}|${p.own}|${fs.toFixed(2)}`;
    if (!p.title || sig === p.plateSig) return;
    p.plateSig = sig;
    const canvas = plateCanvas(p.title, p.own, fs);
    const key = `plate-${p.g}-${++this.plateGen}`;
    this.textures.addCanvas(key, canvas);
    p.plate.setTexture(key).setDisplaySize(canvas.width / PLATE.k, canvas.height / PLATE.k).setOrigin(0.5, PLATE.margin / canvas.height);
    if (p.plateKey) this.textures.remove(p.plateKey);
    p.plateKey = key;
  }

  private show(p: Spot, n: number | null): void {
    p.shown = n;
    p.num.setText(numText(n));
    p.sad.setVisible(n === 0 && !this.final);
    p.sack.setFrame(sackStage(n));
  }

  /**
   * Финал недели (замысел 4.3): мешки итога, награждение победителя в середине круга (корона, надпись), его возврат,
   * общий «Фух!» — конфеты вылетают, числа бегут к нулю, мешки пустеют. Потом `done()` и текущий вид поляны.
   */
  playFinal(f: FinalView, done: () => void): void {
    if (!this.ready) {
      this.queuedFinal = { f, done };
      return;
    }
    this.queuedFinal = null;
    this.finishFinal();
    this.resetShots();
    this.hush();
    for (const g of GROUPS) this.finishFall(this.spots[g]);
    const fin: Final = { view: f, done, timers: [], tweens: [], bits: [] };
    this.final = fin;
    for (const gv of f.groups) {
      const p = this.spots[gv.group];
      this.plateOf(p, gv);
      p.target = gv.candies;
      this.show(p, gv.candies);
      this.placeSpot(gv.group);
    }
    let t = 0;
    for (const s of finalSteps(f.winners.length > 0)) {
      const at = t;
      fin.timers.push(this.time.delayedCall(at, () => this.finalStep(fin, s.step)));
      t += s.ms;
    }
    fin.timers.push(this.time.delayedCall(t, () => this.finishFinal()));
    this.publish();
  }

  private finalStep(fin: Final, step: FinalStep): void {
    if (this.final !== fin) return;
    const { width: W, height: H } = this.scale;
    const c = this.cqw;
    const winners = fin.view.winners;
    this.host.dataset.final = step === 'back' || step === 'rest' ? this.host.dataset.final : step;
    if (step === 'award') {
      this.banner.setText(fin.view.title ?? '').setVisible(true);
      // песня победителя; при ничьей — первого по порядку групп
      const first = GROUPS.find((g) => winners.includes(g));
      if (first) {
        this.songOf = first;
        this.music?.song(first, performance.now());
      }
      const stageH = figureHeight(GLADE_STAGE.y, false) * c;
      winners.forEach((g, i) => {
        const p = this.spots[g];
        const x = (GLADE_STAGE.x + (i - (winners.length - 1) / 2) * 9) * W / 100;
        const y = GLADE_STAGE.y * H / 100;
        p.mascot.setFrame(SNOW_POSE.joy).setDepth(10 + GLADE_STAGE.y + 0.5);
        fin.tweens.push(this.tweens.add({ targets: p.mascot, x, y, scale: stageH / SNOW_CELL.tall, duration: 900, ease: 'Sine.easeInOut' }));
        const crown = this.add.image(x, y - stageH * 1.02, 'crown').setOrigin(0.5, 1).setDepth(10 + GLADE_STAGE.y + 0.6).setAlpha(0);
        crown.setScale((stageH * 0.55) / crown.width);
        fin.bits.push(crown);
        fin.tweens.push(this.tweens.add({ targets: crown, alpha: 1, delay: 900, duration: 400 }));
        fin.tweens.push(this.tweens.add({ targets: crown, y: crown.y - c * 0.6, delay: 1300, duration: 600, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' }));
      });
    } else if (step === 'back') {
      this.stopSong();
      this.banner.setVisible(false);
      for (const t of fin.tweens) t.remove();
      fin.tweens.length = 0;
      for (const b of fin.bits) b.destroy();
      fin.bits.length = 0;
      for (const g of winners) {
        const p = this.spots[g];
        const spot = GLADE_SPOTS[g];
        p.mascot.setFrame(SNOW_POSE.stand);
        const scale = figureHeight(spot.y, false) * c / SNOW_CELL.tall;
        fin.tweens.push(this.tweens.add({ targets: p.mascot, x: spot.x * W / 100, y: spot.y * H / 100, scale, duration: 800, ease: 'Sine.easeInOut' }));
      }
    } else if (step === 'phew') {
      this.music?.phew();
      this.banner.setText(PHEW_TITLE).setVisible(true);
      for (const g of GROUPS) this.phewOf(fin, this.spots[g]);
    }
  }

  /** «Фух!» одной группы: конфеты вылетают из мешка, число бежит к нулю, мешок пустеет, надпись над героем. */
  private phewOf(fin: Final, p: Spot): void {
    const c = this.cqw;
    const spot = GLADE_SPOTS[p.g];
    p.mascot.setFrame(SNOW_POSE.phew).setDepth(10 + spot.y);
    const figH = figureHeight(spot.y, false) * c;
    // сбоку от головы, к середине круга: над головой слово наезжает на таблички заднего ряда
    const side = spot.right ? -1 : 1;
    const word = this.add.text(p.mascot.x + side * figureWidth(spot.y, false) * c * 0.62, p.mascot.y - figH * 0.78, 'Фух!', { fontFamily: 'Marmelad, serif', color: '#ffffff', stroke: '#2a2f6b', strokeThickness: 4 })
      .setOrigin(spot.right ? 1 : 0, 0.5).setDepth(205).setFontSize(Math.max(12, 1.8 * c));
    fin.bits.push(word);
    const from = p.shown ?? 0;
    p.pile.clear();
    p.pile.render();
    const r = this.candyR();
    for (let i = 0; i < Math.min(12, Math.ceil(from / 8)); i++) {
      const img = this.add.image(p.mouthX, p.floorY, 'sweets', `sweet-${i % SWEETS}`).setDisplaySize(r * 2.2, r * 2.2).setDepth(p.sack.depth + 0.15);
      fin.bits.push(img);
      const dx = (Math.random() - 0.5) * 14 * c;
      fin.tweens.push(this.tweens.add({ targets: img, x: p.mouthX + dx, y: p.floorY - (3 + Math.random() * 7) * c, angle: dx * 20, alpha: 0, delay: i * 70, duration: 1300, ease: 'Quad.easeOut' }));
    }
    if (p.shown === null) return;
    const counter = { v: from };
    fin.tweens.push(this.tweens.add({
      targets: counter, v: 0, duration: 1500, ease: 'Sine.easeIn',
      onUpdate: () => this.show(p, Math.round(counter.v)),
      onComplete: () => {
        this.show(p, 0);
        p.sack.setFrame(SACK_EMPTY);
        this.publish();
      },
    }));
  }

  /** Довести финал сразу (конец, скрытая вкладка, «Свернуть»): всё временное убрано, герои на местах, `done()`. */
  finishFinal(): void {
    const fin = this.final;
    if (!fin) return;
    this.final = null;
    this.stopSong();
    for (const t of fin.timers) t.remove();
    for (const t of fin.tweens) t.remove();
    for (const b of fin.bits) b.destroy();
    this.banner.setVisible(false);
    for (const g of GROUPS) {
      const p = this.spots[g];
      p.mascot.setFrame(SNOW_POSE.stand).setDepth(10 + GLADE_SPOTS[g].y);
      p.pile.clear();
      p.pile.render();
      p.shown = null;
      this.placeSpot(g);
    }
    this.host.dataset.final = '';
    // поляна переходит к текущей неделе: её конфеты падают в пустые мешки общим планом, без камеры (если сцену
    // видно — иначе молча); каждая коротко радуется. Платёжки, пришедшие во время финала, — крупным планом после
    // общего падения: у их групп общее падение доходит только до начала крупного плана.
    const v = this.view;
    const quiet = !this.game.loop.running || document.visibilityState !== 'visible';
    const deferred = quiet ? [] : this.finalEvents;
    this.finalEvents = [];
    if (v && v.phase === 'running' && !quiet) {
      const fromOf = new Map<GroupCode, number>();
      for (const e of deferred) if (!fromOf.has(e.group)) fromOf.set(e.group, e.from);
      for (const gv of v.groups) {
        const to = Math.min(gv.candies ?? 0, fromOf.get(gv.group) ?? Infinity);
        if (to <= 0) continue;
        const p = this.spots[gv.group];
        p.target = to;
        this.startFall(p, 0, to);
        this.holdQueue = true;
      }
    }
    if (v) this.apply(v, deferred);
    fin.done();
  }

  private startFall(p: Spot, from: number, to: number): void {
    const plan = fallPlan(to - from);
    this.show(p, from);
    p.jingle.setVisible(true);
    if (this.shot?.group === p.g) this.startDance(p);
    else {
      // общий план (после финала): коротко радуется
      this.setPose(p, SNOW_POSE.joy, p.mascot.flipX, FADE.react);
      p.hop = this.tweens.add({ targets: p.mascot, y: p.mascot.y - this.cqw * 0.8, yoyo: true, duration: 220, repeat: 3 });
    }
    const fall: Fall = { queue: plan.count, timer: null, deadline: null, from, to, hits: 0, total: plan.count, candies: [], hurried: false };
    p.fall = fall;
    fall.deadline = this.time.delayedCall(fallDeadlineMs(to - from), () => {
      if (p.fall !== fall) return;
      this.finishFall(p);
      this.publish();
    });
    fall.timer = this.time.addEvent({ delay: plan.intervalMs, loop: true, callback: () => this.dropCandy(p, fall) });
  }

  /** Следующая конфета начисления — если тел не слишком много и место появления свободно. */
  private dropCandy(p: Spot, fall: Fall): void {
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
  }

  /** Попадания, осадка в горку, конец падения. */
  update(time: number, delta: number): void {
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
    // общее падение после финала кончилось: очередь крупных планов пошла
    if (this.holdQueue && GROUPS.every((g) => !this.spots[g].fall)) {
      this.holdQueue = false;
      this.pump();
      changed = true;
    }
    if (changed) this.publish();
    for (const g of GROUPS) this.danceTick(this.spots[g]);
    GROUPS.forEach((g, i) => this.breathe(this.spots[g], i, delta));
    for (const g of GROUPS) if (this.spots[g].ghost.visible) this.followGhost(this.spots[g]);
    this.placeBubble();
    this.publishCam();
    this.publishDance();
  }

  /** Танец в крупном плане: начало (радость), середина в такт песни до последней конфеты, концовка. */
  private startDance(p: Spot): void {
    const now = this.time.now;
    const d = p.dance;
    if (d) {
      // новое начисление на концовке — снова середина, без начала
      if (d.part === 'outro') Object.assign(d, { part: 'loop', t0: now, idx: -1 });
      return;
    }
    p.hop?.stop();
    p.hop = null;
    p.react?.remove();
    p.react = null;
    const beat = danceBeatMs(TRACKS[p.g].bpm);
    const steps = danceSteps(DANCE_OF[p.g], beat);
    p.dance = { steps, part: 'intro', t0: now, introMs: Math.ceil(steps.introMs / beat) * beat, idx: -1, tween: null, turn: null };
    this.neighbours(p);
  }

  /** Кадр танца по часам сцены: новая поза — в свой момент, сдвиг, подскок и наклон — твином до следующей. */
  private danceTick(p: Spot): void {
    const d = p.dance;
    if (!d) return;
    const now = this.time.now;
    if (d.part === 'intro' && now - d.t0 >= d.introMs) Object.assign(d, { part: 'loop', t0: d.t0 + d.introMs, idx: -1 });
    if (d.part === 'loop' && now - d.t0 >= d.steps.loopMs) {
      d.t0 += Math.floor((now - d.t0) / d.steps.loopMs) * d.steps.loopMs;
      d.idx = -1;
    }
    if (d.part === 'outro' && now - d.t0 >= d.steps.outroMs) return this.stopDance(p);
    const el = now - d.t0;
    const [moves, partMs] = d.part === 'intro' ? [d.steps.intro, d.introMs] : d.part === 'loop' ? [d.steps.loop, d.steps.loopMs] : [d.steps.outro, d.steps.outroMs];
    let i = -1;
    for (let j = 0; j < moves.length; j++) if (moves[j].at <= el) i = j;
    if (i < 0 || i === d.idx) return;
    d.idx = i;
    const next = i + 1 < moves.length ? moves[i + 1].at : partMs;
    this.applyMove(p, d, moves[i], Math.max(16, next - el));
  }

  private applyMove(p: Spot, d: DanceRun, m: Move, ms: number): void {
    const spot = GLADE_SPOTS[p.g];
    const c = this.cqw;
    // «к середине круга» — туда, куда Снегурочка смотрит обычно
    const side = spot.right ? -1 : 1;
    const flip = spot.right !== m.flip;
    this.endTurn(p, d);
    if (flip !== p.mascot.flipX) {
      // смена стороны растворением — две фигуры сразу; поворот через профиль читается как кружение
      this.unghost(p);
      d.turn = this.tweens.add({
        targets: p.mascot, scaleX: p.base * TURN.narrow, duration: Math.min(TURN.ms, ms * TURN.share) / 2, ease: 'Quad.easeIn', yoyo: true,
        onYoyo: () => p.mascot.setFrame(m.frame).setFlipX(flip),
        onComplete: () => { d.turn = null; },
      });
    } else this.setPose(p, m.frame, flip, FADE.dance, Math.min(FADE.dance.ms, ms / 2));
    d.tween?.stop();
    d.tween = this.tweens.add({
      targets: p.mascot, x: spot.x * this.scale.width / 100 + side * m.dx * c, y: spot.y * this.scale.height / 100 - m.hop * c,
      angle: side * m.angle, duration: ms, ease: 'Sine.easeInOut',
    });
  }

  /** Прерванный разворот: ширина обычная, поза — какая успела встать. */
  private endTurn(p: Spot, d: DanceRun): void {
    if (!d.turn) return;
    d.turn.stop();
    d.turn = null;
    p.mascot.setScale(p.base);
  }

  /** Последняя конфета легла: концовка танца. */
  private danceOutro(p: Spot): void {
    const d = p.dance;
    if (d && d.part !== 'outro') Object.assign(d, { part: 'outro', t0: this.time.now, idx: -1 });
  }

  /** Танец окончен или прерван: стоит на своём месте, как обычно. */
  private stopDance(p: Spot): void {
    const d = p.dance;
    if (!d) return;
    d.tween?.stop();
    this.endTurn(p, d);
    p.dance = null;
    this.setPose(p, SNOW_POSE.stand, GLADE_SPOTS[p.g].right, FADE.react);
    p.mascot.setAngle(0);
    this.placeSpot(p.g);
  }

  /** Танец и радость соседей прерваны (свернули, вкладка скрыта, финал). */
  private calm(p: Spot): void {
    this.stopDance(p);
    this.unghost(p);
    if (!p.react) return;
    p.react.remove();
    p.react = null;
    p.mascot.setFrame(SNOW_POSE.stand).setFlipX(GLADE_SPOTS[p.g].right);
  }

  /** Соседки в кадре крупного плана 0,6 с смотрят на танцующую и радуются. */
  private neighbours(p: Spot): void {
    const { width: W, height: H } = this.scale;
    const center = this.shotCenter(p.g);
    const x = GLADE_SPOTS[p.g].x * W / 100;
    for (const g of GROUPS) {
      const n = this.spots[g];
      if (n === p || n.fall || n.dance || n.hop) continue;
      const at = { x: GLADE_SPOTS[g].x * W / 100, y: GLADE_SPOTS[g].y * H / 100 };
      if (!inFrame(center, W, H, CLOSEUP_ZOOM, at)) continue;
      n.react?.remove();
      this.setPose(n, SNOW_POSE.joy, x < at.x, FADE.react);
      n.react = this.time.delayedCall(600, () => {
        n.react = null;
        if (n.dance || n.fall || this.final) return;
        this.setPose(n, SNOW_POSE.stand, GLADE_SPOTS[g].right, FADE.react);
      });
    }
  }

  /**
   * Раз в секунду: кто не танцует и не радуется, на секунду прикрывает глаза в свой такт (период 3–5 с). Поза
   * перетекает за треть секунды — прежняя тает поверх новой; само дыхание — в `breathe`.
   */
  private idleTick(): void {
    this.ticks++;
    if (!this.ready || this.final) return;
    GROUPS.forEach((g, i) => {
      const p = this.spots[g];
      if (p.fall || p.dance || p.hop || p.react) return;
      const frame = (this.ticks + (i * 2) % 5) % (3 + (i % 3)) === 0 ? SNOW_POSE.idle : SNOW_POSE.stand;
      this.setPose(p, frame, p.mascot.flipX, FADE.idle);
    });
    this.talkTick();
  }

  /** Новая поза сразу на фигуре (её читают проверки и танец), прежняя — призраком поверх, тает за `ms` (по умолчанию `fade.ms`). */
  private setPose(p: Spot, frame: number, flipX: boolean, fade: Fade, ms = fade.ms): void {
    const m = p.mascot;
    if (String(m.frame.name) === String(frame) && m.flipX === flipX) return;
    this.unghost(p);
    if (ms >= 16 && this.game.loop.running && document.visibilityState === 'visible') {
      p.ghost.setFrame(m.frame.name).setFlipX(m.flipX).setAlpha(fade.alpha).setVisible(true);
      this.followGhost(p);
      p.ghostFade = this.tweens.add({ targets: p.ghost, alpha: 0, duration: ms, ease: fade.ease, onComplete: () => this.unghost(p) });
    }
    m.setFrame(frame).setFlipX(flipX);
  }

  private followGhost(p: Spot): void {
    const m = p.mascot;
    p.ghost.setPosition(m.x, m.y).setScale(m.scaleX, m.scaleY).setAngle(m.angle).setDepth(m.depth + 0.01);
  }

  private unghost(p: Spot): void {
    p.ghostFade?.stop();
    p.ghostFade = null;
    p.ghost.setVisible(false);
  }

  /**
   * Дыхание в покое (`breath.ts`): кто не занят, плавно вытягивается от ног. Занятая стоит в обычном размере;
   * в финале масштаб ведут его твины — их не трогаем. После занятости дыхание набирает силу за `BREATH.inMs`.
   */
  private breathe(p: Spot, i: number, delta: number): void {
    const free = !this.final && !p.fall && !p.dance && !p.hop && !p.react && !this.tweens.isTweening(p.mascot);
    if (!free) {
      if (p.breath > 0 && !this.final) p.mascot.setScale(p.base);
      p.breath = 0;
      return;
    }
    p.breath = Math.min(1, p.breath + delta / BREATH.inMs);
    const b = breathScale(this.time.now, i, p.breath);
    p.mascot.setScale(p.base * b.sx, p.base * b.sy);
  }

  /** Кто танцует и какая часть — для проверок; пишется, только когда изменилось. */
  private publishDance(): void {
    const sig = GROUPS.filter((g) => this.spots[g].dance).map((g) => `${g}:${this.spots[g].dance!.part}`).join(',');
    if (sig === this.danceSig) return;
    this.danceSig = sig;
    this.host.dataset.dance = sig;
  }

  /** Приближение и видимый прямоугольник камеры — для проверок; пишется, только когда изменились. */
  private publishCam(): void {
    const cam = this.cameras.main;
    const v = cam.worldView;
    const sig = `${cam.zoom.toFixed(2)}|${[v.x, v.y, v.width, v.height, this.scale.width, this.scale.height].map((n) => n.toFixed(1)).join(',')}`;
    if (sig === this.camSig) return;
    this.camSig = sig;
    const [zoom, rect] = sig.split('|');
    this.host.dataset.zoom = zoom;
    this.host.dataset.cam = rect;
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
    if (p.dance) this.danceOutro(p);
    else this.setPose(p, SNOW_POSE.stand, p.mascot.flipX, FADE.react);
    this.show(p, fall.to);
    this.placeSpot(p.g);
    if (this.shot?.group === p.g) this.afterShotFall();
  }

  /** После скрытой вкладки или сна — без догоняющей симуляции. */
  settleAll(): void {
    if (!this.ready) return;
    this.finishFinal();
    this.resetShots();
    this.hush();
    this.quietReset();
    for (const g of GROUPS) this.finishFall(this.spots[g]);
    for (const g of GROUPS) this.unghost(this.spots[g]);
    if (this.view) this.apply(this.view, []);
  }

  /** Диалог начала дня: начнётся, когда поляна свободна (спека части 4, раздел 9). */
  greet(): void {
    this.greetPending = true;
  }

  /** Факты говорящей по текущему виду: своя ли группа кабинета, конфет (= % плана) за неделю. */
  private factsOf(g: GroupCode): LineFacts {
    const gv = this.view?.groups.find((x) => x.group === g);
    return { group: g, own: !!gv?.own, candies: gv?.candies ?? null };
  }

  /** Неделя идёт, поляна свободна и на виду: нет финала, крупного плана, очереди, падений, облачка и диалога. */
  private freeGlade(): boolean {
    return this.ready && this.view?.phase === 'running' && !this.final && !this.shot && !this.closeups.waiting.length && !this.holdQueue && !this.bubble
      && !this.dialog && this.inView && this.game.loop.running && document.visibilityState === 'visible' && GROUPS.every((g) => !this.spots[g].fall);
  }

  private quietReset(): void {
    this.quietLeft = this.quietMs ?? QUIET_MIN_MS + Math.random() * (QUIET_MAX_MS - QUIET_MIN_MS);
  }

  /** Такт покоя: ждущий диалог дня или реплика тишины на общем плане. */
  private talkTick(): void {
    if (!this.freeGlade()) return this.quietReset();
    if (this.greetPending) return this.startGreet();
    if (this.quietMs !== null) this.quietLeft = Math.min(this.quietLeft, this.quietMs);
    this.quietLeft -= 1000;
    if (this.quietLeft > 0) return;
    for (const g of shuffled(GROUPS)) {
      const line = pickLine('quiet', 'any', this.factsOf(g), this.recent, Math.random);
      if (line) return this.say(g, line);
    }
    this.quietReset();
  }

  /** Диалог дня: одна начинает, одна или две отвечают — все разные. */
  private startGreet(): void {
    this.greetPending = false;
    const picked: { g: GroupCode; line: Line }[] = [];
    const used = [...this.recent];
    const take = (role: LineRole): void => {
      for (const g of shuffled(GROUPS)) {
        if (picked.some((x) => x.g === g)) continue;
        const line = pickLine('greet', role, this.factsOf(g), used, Math.random);
        if (!line) continue;
        picked.push({ g, line });
        used.push(line.id);
        return;
      }
    };
    take('opener');
    if (!picked.length) return;
    take('reply');
    if (Math.random() < 0.5) take('reply');
    const step = (i: number): void => {
      this.dialog = null;
      this.say(picked[i].g, picked[i].line);
      if (i + 1 < picked.length) this.dialog = this.time.delayedCall(LINE_MS + DIALOG_GAP_MS, () => step(i + 1));
    };
    step(0);
  }

  /** Начало падения в крупном плане: впервые за неделю 90 / 100 / 150 % — её реплика, иначе реплика начисления. */
  private speakShot(g: GroupCode, from: number, to: number): void {
    if (this.speakLevel(g, from, to)) return;
    if (this.time.now - this.lastCharge < CHARGE_GAP_MS) return;
    const near = this.inFrameOf(g);
    const first = near.length && Math.random() < 0.5 ? near[Math.floor(Math.random() * near.length)] : g;
    // облачко должно целиком встать над головой: на телефоне оно в 3–4 строки, а у заднего ряда камера упирается
    // в верх поляны — тогда говорит следующая, у кого помещается; ни у кого — крупный план без реплики
    for (const who of [first, ...shuffled([g, ...near].filter((n) => n !== first))]) {
      const role: LineRole = who === g ? 'self' : 'neighbor';
      const line = pickLine('charge', role, this.factsOf(who), this.recent, Math.random);
      if (!line || !this.fitsAbove(g, who, line)) continue;
      this.charged();
      this.say(who, line, CLOSEUP_ZOOM);
      return;
    }
  }

  /** Рост from → to перешёл порог, который группе на этой неделе ещё не звучал, — говорит сама. */
  private speakLevel(g: GroupCode, from: number, to: number): boolean {
    const kind = thresholdOf(from, to);
    const week = this.view?.week ?? 0;
    if (!kind || this.reached.has(`${week}:${g}:${kind}`)) return false;
    for (const [t, k] of LEVELS) if (t <= to) this.reached.add(`${week}:${g}:${k}`);
    const line = pickLine(kind, 'self', this.factsOf(g), this.recent, Math.random);
    // облачко порога над её головой не помещается в кадре (телефон, задний ряд) — пусть скажет реплику начисления
    if (!line || !this.fitsAbove(g, g, line)) return false;
    this.charged();
    this.say(g, line, CLOSEUP_ZOOM);
    return true;
  }

  /** Прозвучала реплика начисления или порога: следующая — не раньше чем через 20 с. */
  private charged(): void {
    this.chargePrev = this.lastCharge;
    this.chargeShot = this.shot;
    this.lastCharge = this.time.now;
  }

  /** Острие хвостика: чуть выше макушки группы `g` на её месте (`x` — где она сейчас). */
  private headOf(g: GroupCode, x = GLADE_SPOTS[g].x * this.scale.width / 100): { x: number; y: number } {
    const y = GLADE_SPOTS[g].y;
    return { x, y: y * this.scale.height / 100 - figureHeight(y, false) * this.cqw - 0.3 * this.cqw };
  }

  /** Соседки в кадре крупного плана группы — целиком, с местом под облачко над головой; не падают и не танцуют. */
  private inFrameOf(g: GroupCode): GroupCode[] {
    const { width: W, height: H } = this.scale;
    const center = this.shotCenter(g);
    return GROUPS.filter((n) => {
      if (n === g || this.spots[n].fall || this.spots[n].dance) return false;
      const head = this.headOf(n);
      return inFrame(center, W, H, CLOSEUP_ZOOM, { x: head.x, y: GLADE_SPOTS[n].y * H / 100 })
        && inFrame(center, W, H, CLOSEUP_ZOOM, { x: head.x, y: head.y - BUBBLE_ROOM * this.cqw });
    });
  }

  /**
   * Текст облачка: в 20 сотых ширины кадра, на экране не мельче 12 px при приближении `zoom`. Облачко живёт в мире и
   * растёт с камерой: в крупном плане телефона прежние 12 px мира становились 22 px экрана и 3–4 строками, которым
   * у заднего ряда не хватало места над головой.
   */
  private bubbleText(text: string, zoom: number): Phaser.GameObjects.Text {
    const c = this.cqw;
    return this.add.text(0, 0, text, {
      fontFamily: FONT, fontStyle: '800', color: '#24306e', align: 'center', wordWrap: { width: 20 * c },
    }).setFontSize(Math.max(12 / zoom, 1.5 * c)).setOrigin(0.5).setResolution(2);
  }

  /** Облачко реплики целиком над головой `n` (с хвостиком и отступом) в кадре крупного плана группы `g`. */
  private fitsAbove(g: GroupCode, n: GroupCode, line: Line): boolean {
    const { width: W, height: H } = this.scale;
    const c = this.cqw;
    const probe = this.bubbleText(line.text, CLOSEUP_ZOOM);
    const room = probe.displayHeight + 1.1 * c + 1.2 * c + c;
    probe.destroy();
    const head = this.headOf(n);
    return inFrame(this.shotCenter(g), W, H, CLOSEUP_ZOOM, { x: head.x, y: head.y - room });
  }

  /** Облачко с репликой над головой говорящей; прежнее облачко уходит. `zoom` — приближение, при котором его читают. */
  private say(g: GroupCode, line: Line, zoom = 1): void {
    this.unsay();
    const text = this.bubbleText(line.text, zoom).setDepth(211).setAlpha(0);
    const gfx = this.add.graphics().setDepth(210).setAlpha(0);
    const b: Bubble = { g, id: line.id, gfx, text, timer: null, fade: null, sig: '' };
    this.bubble = b;
    this.recent = [...this.recent, line.id].slice(-RECENT);
    this.quietReset();
    b.fade = this.tweens.add({ targets: [gfx, text], alpha: 1, duration: LINE_IN_MS });
    b.timer = this.time.delayedCall(LINE_MS - LINE_OUT_MS, () => {
      b.fade?.stop();
      b.fade = this.tweens.add({ targets: [gfx, text], alpha: 0, duration: LINE_OUT_MS, onComplete: () => this.bubble === b && this.unsay() });
    });
    this.host.dataset.line = `${g}:${line.id}`;
    this.placeBubble();
  }

  /** Облачко убрано (диалог — нет). */
  private unsay(): void {
    const b = this.bubble;
    if (!b) return;
    this.bubble = null;
    b.timer?.remove();
    b.fade?.stop();
    b.gfx.destroy();
    b.text.destroy();
    this.host.dataset.line = '';
    this.host.dataset.lineBox = '';
    this.host.dataset.lineHead = '';
  }

  /** Облачко и остаток диалога убраны (крупный план, финал, свернули, вкладка скрыта). */
  private hush(): void {
    this.unsay();
    this.dialog?.remove();
    this.dialog = null;
  }

  /**
   * Облачко над головой говорящей. Живёт в мире поляны и приближается вместе с ним (спека части 4, раздел 6);
   * целиком в видимом кадре камеры с отступом в сотую ширины; не влезает сверху — опускается, хвостик тянется к голове.
   */
  private placeBubble(): void {
    const b = this.bubble;
    if (!b) return;
    const v = this.cameras.main.worldView;
    const c = this.cqw;
    const { x: ax, y: ay } = this.headOf(b.g, this.spots[b.g].mascot.x);
    const w = b.text.displayWidth + 1.8 * c;
    const h = b.text.displayHeight + 1.1 * c;
    const m = c;
    const x = clampTo(ax - w / 2, v.x + m, v.x + v.width - m - w);
    const y = clampTo(ay - 1.2 * c - h, v.y + m, v.y + v.height - m - h);
    const sig = [x, y, w, h, ax, ay].map((n) => n.toFixed(1)).join(',');
    if (sig === b.sig) return;
    b.sig = sig;
    const r = Math.min(h / 2, 0.9 * c);
    const half = 0.7 * c;
    const tx = clampTo(ax, x + r + half, x + w - r - half);
    const g = b.gfx.clear();
    g.lineStyle(2, 0xc9d6f5, 1).fillStyle(0xffffff, 1);
    const tail = ay > y + h + c * 0.3;
    if (tail) {
      g.fillTriangle(tx - half, y + h - 1, tx + half, y + h - 1, ax, ay);
      g.strokeTriangle(tx - half, y + h - 1, tx + half, y + h - 1, ax, ay);
    }
    g.fillRoundedRect(x, y, w, h, r).strokeRoundedRect(x, y, w, h, r);
    if (tail) g.fillRect(tx - half + 2, y + h - 2, 2 * half - 4, 3);
    b.text.setPosition(x + w / 2, y + h / 2);
    this.host.dataset.lineBox = [x, y, w, h].map((n) => n.toFixed(1)).join(',');
    this.host.dataset.lineHead = [ax, ay].map((n) => n.toFixed(1)).join(',');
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
    this.host.dataset.closeup = this.shot?.group ?? '';
    this.host.dataset.queue = this.closeups.waiting.map((w) => w.group).join(',');
  }
}
