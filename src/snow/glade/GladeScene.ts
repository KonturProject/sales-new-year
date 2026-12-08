import * as Phaser from 'phaser';
import { sackStage, type CandyEvent } from '@/engine/snow';
import { GROUPS, type GroupCode } from '@/engine/types';
import { SACK_CELL, SNOW_ART, SNOW_CELL, SNOW_POSE } from '../art';
import { figureHeight, figureWidth, GLADE_SPOTS, GLADE_STAGE, sackBottom, sackOffset, sackSize, spotScale } from '../layout';
import type { FinalView, GladeGroupView, GladeView } from '../view';
import { CAM_MS, CLOSEUP_ZOOM, closeupCenter, inFrame, sackCenter, sackZoom } from './camera';
import { enqueue, nextShot, NO_CLOSEUPS, syncWaiting, type Closeups, type Shot } from './closeup';
import { BREATH, breathScale } from './breath';
import { DANCE_OF, danceBeatMs, danceIntroMs, danceLoops, danceSteps, type Dance, type Move } from './dance';
import { finalSteps, type FinalStep } from './final';
import { fallShown, fallUpdate, HURRY_MAX, HURRY_MS, hurryFall } from './fall';
import { candyPath, POUR, pourPlan, pourSlots, spawnOf, type Slot } from './pour';
import type { SnowSound } from '../sound/engine';
import { TRACKS } from '../sound/tracks';
import { PLATE, plateCanvas } from './plate';
import type { Line, LineRole } from '../lines/lines';
import { pickLine, RECENT, thresholdOf, type LineFacts } from '../lines/pick';

/** Конфет в полёте на всей поляне не больше — следующая ждёт такт. */
const MAX_BODIES = 40;
const SWEETS = 12;
/** Сторона кадра конфеты в атласе. */
const SWEET_PX = 64;
const FLAKES = 40;
/**
 * Мешок «просвечивает» (08.12): сзади открытый мешок (кадр 5) тёмным нутром, внутри конфеты, поверх тот же мешок
 * на 30 %. Прежняя картинка мешка тает за 0,4 с.
 */
const SEE = { inside: 0x4a3a2a, front: 0.3, openMs: 400 } as const;
/**
 * Рост мешка после танца: за первые 250 мс из 800 плотнеет, потом картинка — по новому числу, ширина растёт с
 * пружинкой. Без камеры (общий план после финала) — пауза перед ростом. Своя платёжка ждёт — рост сразу.
 */
const GROW = { ms: 800, opaqueMs: 250, pauseMs: 500 } as const;
/** После роста мешка камера ещё стоит. */
const HOLD_MS = 300;
/** Полёт конфеты, когда досыпаем быстро. */
const HURRY_FLIGHT_MS = 250;
const backOut = (k: number) => {
  const c = 1.70158;
  return 1 + (c + 1) * (k - 1) ** 3 + c * (k - 1) ** 2;
};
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

/** Конфета в полёте: её место, откуда вылетела (доли ширины мешка), когда и сколько летит. */
interface Candy {
  img: Phaser.GameObjects.Image;
  slot: number;
  from: { x: number; y: number };
  born: number;
  ms: number;
}

/**
 * Начисление в мешок (08.12): `open` — мешок просвечивает, видно, что уже лежит; `pour` — конфеты по одной летят в
 * свои места (`pour.ts`), число растёт на каждой; `full` — легли, мешок ждёт роста (в крупном плане — танца);
 * `grow` — мешок плотнеет и растёт до размера по `to`. Пока начисление идёт, мешок — размера по `from`.
 */
interface Fall {
  from: number;
  to: number;
  stage: 'open' | 'pour' | 'full' | 'grow';
  seed: number;
  slots: Slot[];
  /** Занятых мест: лежали до начисления и уже легли. */
  landed: number;
  queue: number;
  total: number;
  hits: number;
  intervalMs: number;
  timer: Phaser.Time.TimerEvent | null;
  candies: Candy[];
  /** Досыпается быстро (своя платёжка ждёт за чужим крупным планом). */
  hurried: boolean;
  /** Сам ведёт себя до роста (общий план после финала); в крупном плане шаги задаёт сцена. */
  auto: boolean;
  pause: Phaser.Time.TimerEvent | null;
  growAt: number;
  growMs: number;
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
  /** Мешок поверх конфет, пока он просвечивает, и прежняя картинка мешка, тающая при «просвете». */
  front: Phaser.GameObjects.Sprite;
  sackGhost: Phaser.GameObjects.Sprite;
  seeFade: Phaser.Tweens.Tween | null;
  /** Мешок просвечивает: сзади нутро, внутри горка `pile`, поверх `front`. */
  open: boolean;
  /** Горло мешка (откуда вылетают конфеты «Фух!») и середина кадра крупного плана. */
  floorY: number;
  mouthX: number;
  mouthW: number;
  /** Мешок: середина, низ клетки листа и ширина — места конфет считаются от них. */
  sackX: number;
  sackBottom: number;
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
  /** Сколько кругов середины осталось (с текущим). */
  loops: number;
}

/** Идущий финал недели: таймеры шагов, твины и временные картинки (корона, вылетающие конфеты, «Фух!»). */
interface Final {
  view: FinalView;
  done: () => void;
  timers: Phaser.Time.TimerEvent[];
  tweens: Phaser.Tweens.Tween[];
  bits: Phaser.GameObjects.GameObject[];
}

/**
 * Идущий крупный план (08.12, порядок владельца): камера к мешку, мешок просвечивает → конфеты внутрь → камера
 * отъезжает к кадру «Снегурочка и мешок» → танец → мешок растёт. `hurryBy` — своя платёжка ждёт: досыпать быстро,
 * без отъезда и танца.
 */
interface ShotRun {
  group: GroupCode;
  phase: 'approach' | 'pour' | 'back' | 'dance' | 'grow';
  timer: Phaser.Time.TimerEvent | null;
  /** Своя платёжка ждёт: к этому времени сцены (мс) крупный план должен кончиться — не позже 1,5 с после её прихода. */
  hurryBy: number | null;
  /** До какого числа насыпали: платёжка той же группы после насыпания — новый крупный план на остаток. */
  poured: number | null;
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

/** Пустой открытый мешок (кадр 5 листа): после «Фух!» и сзади, пока мешок просвечивает. */
const SACK_EMPTY = 5;
const PHEW_TITLE = 'Фух! На этой неделе я поработала на максимум!';

const FONT = "'Nunito Variable', sans-serif";
const numText = (n: number | null) => (n === null ? '—' : String(n));

/**
 * Поляна Снегурочек: фон, шестеро в кругу, мешки с числами, таблички, лёгкий снег. Начисление от платёжки РГ —
 * мешок просвечивает, конфеты по `pourPlan` падают внутрь, каждая прибавляет к числу; потом мешок растёт.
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
  /** Чья песня сейчас звучит из сцены (крупный план или награждение) и с какого времени сцены: танец — в её такт. */
  private songOf: GroupCode | null = null;
  private songAt = 0;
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
        front: this.add.sprite(0, 0, 'sack', SACK_EMPTY).setOrigin(0.5, 1).setDepth(depth - 0.03).setAlpha(SEE.front).setVisible(false),
        sackGhost: this.add.sprite(0, 0, 'sack', 0).setOrigin(0.5, 1).setDepth(depth - 0.02).setVisible(false),
        seeFade: null, open: false,
        jingle: this.add.text(0, 0, 'Полный Jingle Bells', { fontFamily: 'Marmelad, serif', color: '#ffe27a', stroke: '#2a1a08', strokeThickness: 4 }).setOrigin(0.5, 1).setDepth(200).setVisible(false),
        floorY: 0, mouthX: 0, mouthW: 0, sackX: 0, sackBottom: 0, sackW: 0, shown: null, target: null, own: false, fall: null, hop: null, dance: null, react: null,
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
    for (const g of GROUPS) this.placeSpot(g);
    // новый размер посреди крупного плана: та же группа в кадре, без рывка и без края фона
    const cam = this.cameras.main;
    if (this.shot) {
      cam.panEffect.reset();
      cam.zoomEffect.reset();
      const f = this.shotFrame(this.shot);
      cam.setZoom(f.zoom).centerOn(f.x, f.y);
    } else if (cam.zoom !== 1) {
      cam.panEffect.reset();
      cam.zoomEffect.reset();
      cam.setZoom(1).centerOn(W / 2, H / 2);
    }
  }

  /** Радиус конфеты «Фух!» в пикселях кадра поляны. */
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
    this.placeSack(p);
  }

  /**
   * Ширина мешка: пока идёт начисление — по числу до него (мешок растёт только в конце), при росте — от него к цели
   * с пружинкой, иначе — по цели.
   */
  private sackWidth(p: Spot): number {
    const y = GLADE_SPOTS[p.g].y;
    const f = p.fall;
    if (!f) return sackSize(p.target, y, false).w * this.cqw;
    const a = sackSize(f.from, y, false).w * this.cqw;
    if (f.stage !== 'grow') return a;
    const solid = f.growMs * GROW.opaqueMs / GROW.ms;
    const k = Math.min(1, Math.max(0, (this.time.now - f.growAt - solid) / Math.max(1, f.growMs - solid)));
    return a + (sackSize(f.to, y, false).w * this.cqw - a) * backOut(k);
  }

  /** Мешок, число и надписи при нём; горка внутри просвечивающего мешка — по его ширине. */
  private placeSack(p: Spot): void {
    const spot = GLADE_SPOTS[p.g];
    const c = this.cqw;
    const x = spot.x * this.scale.width / 100;
    const y = spot.y * this.scale.height / 100;
    const s = spotScale(spot.y);
    const half = figureWidth(spot.y, false) * c / 2;
    const w = this.sackWidth(p);
    const left = spot.right ? x + half + sackOffset(w) + w * 0.48 : x - half + sackOffset(w);
    const cx = left + w / 2;
    const bottom = y - sackBottom(spot.y) * c;
    const h = w * SACK_CELL.h / SACK_CELL.w;
    const resized = Math.abs(w - p.sackW) > 0.5;
    p.sackW = w;
    p.sackX = cx;
    p.sackBottom = bottom;
    p.sack.setPosition(cx, bottom).setDisplaySize(w, h);
    p.front.setPosition(cx, bottom).setDisplaySize(w, h);
    p.sackGhost.setPosition(cx, bottom).setDisplaySize(w, h);
    // «Пусто, грустно» — под самим мешком и наружу, от фигурки: пустой мешок узкий, надпись шире
    p.sad.setOrigin(spot.right ? 0 : 1, 0).setPosition(spot.right ? left : left + w, bottom + 0.1 * c).setFontSize(Math.max(9, 1.25 * c));
    p.num.setPosition(cx, bottom - w * 0.38).setFontSize(Math.max(10, 1.6 * s * c));
    p.jingle.setPosition(cx, bottom - w * 1.25).setFontSize(Math.max(12, 1.7 * c));
    p.mouthX = cx;
    p.mouthW = w * 0.5;
    p.floorY = bottom - w * 0.45;
    p.pile.setPosition(cx, bottom);
    if (p.open && resized) this.paintPile(p);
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
          p.target = gv.candies;
          this.show(p, gv.candies);
        } else {
          // новое начисление посреди крупного плана: пока конфеты сыплются — досыпаем до числа в карточке; после —
          // сцена доигрывает, остаток — следующим крупным планом той же группы (`shotDone`)
          const to = gv.candies!;
          if (to > cur.to && this.shot?.phase === 'dance') this.speakLevel(gv.group, cur.to, to);
          this.closeups = { ...this.closeups, current: { ...cur, to } };
          if (p.fall && (p.fall.stage === 'open' || p.fall.stage === 'pour')) {
            p.fall.to = to;
            p.target = to;
          }
        }
      } else if (p.fall && gv.candies !== null && fallUpdate(p.fall.to, gv.candies) === 'retarget') {
        p.fall.to = gv.candies;
        p.target = gv.candies;
      } else {
        // платёжку сняли во время падения (или плана больше нет) — праздник кончается сразу, число как в карточке
        this.finishFall(p);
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

  /** Кадр крупного плана по его шагу: пока конфеты сыплются — у мешка (2,6–3,4), потом — Снегурочка и мешок (1,8). */
  private shotFrame(run: ShotRun): { x: number; y: number; zoom: number } {
    const p = this.spots[run.group];
    if (run.phase === 'approach' || run.phase === 'pour') {
      const zoom = sackZoom(p.sackW, this.scale.height);
      return { ...sackCenter({ x: p.sackX, bottom: p.sackBottom, w: p.sackW }, this.scale.width, this.scale.height, zoom), zoom };
    }
    return { ...this.shotCenter(run.group), zoom: CLOSEUP_ZOOM };
  }

  private moveCam(run: ShotRun, ms: number): void {
    const f = this.shotFrame(run);
    const cam = this.cameras.main;
    cam.pan(f.x, f.y, ms, 'Sine.easeInOut', true);
    cam.zoomTo(f.zoom, ms, 'Sine.easeInOut', true);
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

  /** Камера к мешку группы, мешок просвечивает; подъехала — конфеты внутрь до текущей цели очереди. */
  private startShot(s: Shot): void {
    const p = this.spots[s.group];
    if (p.fall) this.finishFall(p);
    p.target = s.from;
    this.show(p, s.from);
    this.placeSpot(s.group);
    const run: ShotRun = { group: s.group, phase: 'approach', timer: null, hurryBy: null, poured: null };
    this.shot = run;
    this.hush();
    this.quietReset();
    this.startFall(p, s.from, s.to, false);
    this.moveCam(run, CAM_MS.approach);
    run.timer = this.time.delayedCall(CAM_MS.approach, () => {
      if (this.shot !== run) return;
      run.timer = null;
      const cur = this.closeups.current;
      if (!cur || cur.group !== s.group || !p.fall) {
        this.finishFall(p);
        return this.shotDone();
      }
      run.phase = 'pour';
      p.fall.to = cur.to;
      p.target = cur.to;
      // песня группы — с начала насыпания; танец потом вступит в её такт
      this.startSong(p.g);
      this.pourNow(p);
      if (run.hurryBy !== null) this.hurryShot();
      this.publish();
    });
    this.publish();
  }

  private startSong(g: GroupCode): void {
    if (this.songOf === g) return;
    this.songOf = g;
    this.songAt = this.time.now;
    this.music?.song(g, performance.now());
  }

  private stopSong(): void {
    if (this.songOf === null) return;
    this.songOf = null;
    this.music?.stop(600);
  }

  /** Своя платёжка ждёт за чужим крупным планом: досыпать за 1,5 с; после насыпания — без отъезда и танца, мешок сразу. */
  private hurryShot(): void {
    const run = this.shot;
    if (!run || run.hurryBy === null || run.phase === 'approach') return;
    const p = this.spots[run.group];
    if (run.phase !== 'pour') {
      this.stopDance(p);
      this.finishFall(p);
      return this.shotDone();
    }
    const fall = p.fall;
    if (!fall || fall.hurried) return;
    fall.hurried = true;
    this.stopSong();
    const h = hurryFall({ queue: fall.queue, total: fall.total });
    fall.queue = h.queue;
    fall.total = h.total;
    fall.timer?.remove();
    fall.timer = this.time.addEvent({ delay: h.intervalMs, loop: true, callback: () => this.dropCandy(p, fall) });
    // подъезд к чужой мог съесть часть срока: к сроку всё встаёт на место, камера едет к своей
    run.timer?.remove();
    run.timer = this.time.delayedCall(Math.max(0, run.hurryBy - this.time.now), () => {
      if (this.shot !== run) return;
      this.finishFall(p);
      this.shotDone();
    });
  }

  /** Конфеты легли: камера отъезжает к кадру «Снегурочка и мешок», потом танец. Своя ждёт — мешок сразу и дальше. */
  private afterPour(): void {
    const run = this.shot;
    if (!run || run.phase !== 'pour') return;
    const p = this.spots[run.group];
    run.poured = p.fall?.to ?? null;
    if (run.hurryBy !== null) {
      this.finishFall(p);
      return this.shotDone();
    }
    run.phase = 'back';
    this.moveCam(run, CAM_MS.back);
    run.timer = this.time.delayedCall(CAM_MS.back, () => {
      if (this.shot !== run) return;
      run.timer = null;
      run.phase = 'dance';
      this.startDance(p);
      const cur = this.closeups.current;
      if (cur?.group === run.group) this.speakShot(run.group, cur.from, run.poured ?? cur.to);
      this.publish();
    });
    this.publish();
  }

  /** Танец кончился: мешок растёт (`endGrow` — пауза и дальше). */
  private afterDance(p: Spot): void {
    const run = this.shot;
    if (!run || run.group !== p.g || run.phase !== 'dance') return;
    run.phase = 'grow';
    if (p.fall) this.growSack(p, GROW.ms);
    else this.shotDone();
    this.publish();
  }

  /** Крупный план кончился: камера едет к следующему в очереди или на общий план. */
  private shotDone(): void {
    const run = this.shot;
    run?.timer?.remove();
    this.shot = null;
    this.stopSong();
    this.quietReset();
    // платёжка той же группы после насыпания — остаток следующим крупным планом (своя ждёт — после своей)
    const cur = this.closeups.current;
    let waiting = this.closeups.waiting;
    if (run && cur?.group === run.group && run.poured !== null && cur.to > run.poured) {
      const at = run.hurryBy !== null && waiting.length ? 1 : 0;
      const rest = waiting.filter((w) => w.group !== run.group);
      waiting = [...rest.slice(0, at), { group: run.group, from: run.poured, to: cur.to }, ...rest.slice(at)];
    }
    this.closeups = { current: null, waiting };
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
    p.sad.setVisible(n === 0 && !this.final && !p.open);
    if (!p.open) p.sack.setFrame(sackStage(n));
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
        this.startFall(p, 0, to, true);
        this.holdQueue = true;
      }
    }
    if (v) this.apply(v, deferred);
    fin.done();
  }

  /**
   * Начисление в мешок: мешок просвечивает (видно, что уже лежит), число — `from`, размер мешка — по `from`.
   * Конфеты — с `pourNow`: в крупном плане, когда камера подъехала; на общем плане — сами, через 0,4 с.
   */
  private startFall(p: Spot, from: number, to: number, auto: boolean): void {
    if (p.fall) this.finishFall(p);
    const plan = pourPlan(from, to);
    const seed = Math.floor(Math.random() * 1e9);
    const fall: Fall = {
      from, to, stage: 'open', seed, slots: pourSlots(seed), landed: plan.prefill, queue: plan.count, total: plan.count, hits: 0,
      intervalMs: plan.intervalMs, timer: null, candies: [], hurried: false, auto, pause: null, growAt: 0, growMs: GROW.ms,
    };
    p.fall = fall;
    p.target = to;
    this.show(p, from);
    this.openSack(p);
    if (auto) fall.pause = this.time.delayedCall(SEE.openMs, () => this.pourNow(p));
  }

  /** Конфеты пошли: первая сразу, дальше — через `intervalMs`. На общем плане Снегурочка коротко радуется. */
  private pourNow(p: Spot): void {
    const fall = p.fall;
    if (!fall || fall.stage !== 'open') return;
    fall.stage = 'pour';
    fall.pause = null;
    p.jingle.setVisible(true);
    if (fall.auto) {
      this.setPose(p, SNOW_POSE.joy, p.mascot.flipX, FADE.react);
      const y = p.mascot.y;
      p.hop = this.tweens.add({
        targets: p.mascot, y: y - this.cqw * 0.8, yoyo: true, duration: 220, repeat: 3,
        onComplete: () => {
          p.mascot.setY(y);
          p.hop = null;
          this.setPose(p, SNOW_POSE.stand, p.mascot.flipX, FADE.react);
        },
      });
    }
    this.dropCandy(p, fall);
    fall.timer = this.time.addEvent({ delay: fall.intervalMs, loop: true, callback: () => this.dropCandy(p, fall) });
  }

  /** Следующая конфета — в следующее свободное место; на поляне в полёте не больше `MAX_BODIES`. */
  private dropCandy(p: Spot, fall: Fall): void {
    if (fall.stage !== 'pour' || fall.queue <= 0) return;
    if (this.bodies() >= MAX_BODIES) return;
    fall.queue--;
    const slot = Math.min(fall.landed + fall.candies.length, fall.slots.length - 1);
    const img = this.add.image(0, 0, 'sweets', `sweet-${fall.slots[slot].sweet % SWEETS}`).setDepth(p.sack.depth + 0.15);
    const c: Candy = { img, slot, from: spawnOf(fall.seed, slot), born: this.time.now, ms: fall.hurried ? HURRY_FLIGHT_MS : POUR.flightMs };
    fall.candies.push(c);
    this.flyCandy(p, fall, c, 0);
  }

  /** Конфета в доле `t` полёта — в мире поляны: места считаются от нынешнего мешка (окно могло смениться). */
  private flyCandy(p: Spot, fall: Fall, c: Candy, t: number): void {
    const s = fall.slots[c.slot];
    const at = candyPath(t, c.from, s);
    const w = p.sackW;
    c.img.setPosition(p.sackX + at.x * w, p.sackBottom - at.y * w).setDisplaySize(POUR.candy * w, POUR.candy * w).setRotation(s.rot * Math.min(1, t));
  }

  /** Мешок просвечивает: сзади открытый мешок тёмным нутром, внутри — что уже лежит, поверх — ткань на 30 %. */
  private openSack(p: Spot): void {
    p.seeFade?.stop();
    // прежняя картинка мешка тает поверх: форма меняется без рывка
    p.sackGhost.setFrame(p.sack.frame.name).setAlpha(1).setVisible(true);
    p.open = true;
    p.sack.setFrame(SACK_EMPTY).setTint(SEE.inside);
    p.front.setFrame(SACK_EMPTY).setAlpha(SEE.front).setVisible(true);
    // тёмное число на тёмном нутре не читается
    p.num.setColor('#fff4dc').setStroke('#3a2410', Math.max(2, Number.parseFloat(String(p.num.style.fontSize)) * 0.2));
    p.sad.setVisible(false);
    this.placeSack(p);
    this.paintPile(p);
    p.seeFade = this.tweens.add({
      targets: p.sackGhost, alpha: 0, duration: SEE.openMs, ease: 'Sine.easeInOut',
      onComplete: () => {
        p.sackGhost.setVisible(false);
        p.seeFade = null;
      },
    });
  }

  /** Мешок снова плотный, картинка — по числу; горка внутри не видна. */
  private solidify(p: Spot): void {
    p.open = false;
    p.seeFade?.stop();
    p.seeFade = null;
    p.sackGhost.setVisible(false);
    p.sack.clearTint();
    p.pile.clear();
    p.pile.render();
    p.num.setColor('#4a2a0c').setStroke('#4a2a0c', 0);
    this.show(p, p.shown);
  }

  /** Горка внутри просвечивающего мешка: занятые места впечатаны в текстуру размером с открытый мешок. */
  private paintPile(p: Spot): void {
    const fall = p.fall;
    if (!fall || !p.open) return;
    const pw = Math.max(8, Math.ceil(p.sackW));
    const ph = Math.max(8, Math.ceil(p.sackW * 1.1));
    if (p.pile.width !== pw || p.pile.height !== ph) p.pile.resize(pw, ph);
    p.pile.clear();
    for (let i = 0; i < fall.landed; i++) this.stampSlot(p, fall.slots[i]);
    p.pile.render();
  }

  private stampSlot(p: Spot, s: Slot): void {
    const w = p.sackW;
    p.pile.stamp('sweets', `sweet-${s.sweet % SWEETS}`, (0.5 + s.x) * w, p.pile.height - s.y * w, { scale: (POUR.candy * w) / SWEET_PX, rotation: s.rot });
  }

  /** Конфета легла в своё место: впечатана в горку, число растёт. */
  private land(p: Spot, fall: Fall, c: Candy): void {
    fall.candies.splice(fall.candies.indexOf(c), 1);
    c.img.destroy();
    fall.landed++;
    fall.hits++;
    if (p.open) {
      this.stampSlot(p, fall.slots[c.slot]);
      p.pile.render();
    }
    this.show(p, fallShown(fall.from, fall.to, fall.hits, fall.total));
  }

  /** Все легли: мешок полон и ждёт роста — в крупном плане после танца, на общем плане — через паузу. */
  private pourDone(p: Spot): void {
    const fall = p.fall;
    if (!fall) return;
    fall.timer?.remove();
    fall.timer = null;
    fall.stage = 'full';
    p.jingle.setVisible(false);
    if (this.shot?.group === p.g && !fall.auto) this.afterPour();
    // общий план — сам, через паузу; крупного плана этой группы уже нет — тоже сам, мешок не остаётся открытым
    else fall.pause = this.time.delayedCall(GROW.pauseMs, () => this.growSack(p, GROW.ms));
  }

  private growSack(p: Spot, ms: number): void {
    const fall = p.fall;
    if (!fall) return;
    fall.pause = null;
    fall.stage = 'grow';
    fall.growAt = this.time.now;
    fall.growMs = ms;
  }

  /** Рост: ткань плотнеет, потом картинка — по новому числу и ширина с пружинкой; кончился — начисление позади. */
  private growTick(p: Spot, fall: Fall): boolean {
    const el = this.time.now - fall.growAt;
    const solid = fall.growMs * GROW.opaqueMs / GROW.ms;
    if (el < solid) p.front.setAlpha(SEE.front + (1 - SEE.front) * el / solid);
    else {
      if (p.open) this.solidify(p);
      p.front.setAlpha(Math.max(0, 1 - (el - solid) / Math.max(1, (fall.growMs - solid) * 0.5)));
    }
    this.placeSack(p);
    if (el < fall.growMs) return false;
    this.endGrow(p);
    return true;
  }

  private endGrow(p: Spot): void {
    const fall = p.fall;
    if (!fall) return;
    p.front.setVisible(false);
    p.fall = null;
    this.show(p, fall.to);
    this.placeSpot(p.g);
    const run = this.shot;
    if (run?.group === p.g && run.phase === 'grow') {
      run.timer = this.time.delayedCall(HOLD_MS, () => {
        if (this.shot === run) this.shotDone();
      });
    }
  }

  /** Попадания, осадка в горку, конец падения. */
  update(_time: number, delta: number): void {
    this.frames++;
    for (const f of this.flakes) {
      f.y += this.cqw * 0.06;
      if (f.y > this.scale.height) f.y = -4;
    }
    let changed = false;
    const now = this.time.now;
    for (const g of GROUPS) {
      const p = this.spots[g];
      const fall = p.fall;
      if (!fall) continue;
      // у мешка камера ближе, чем в крупном плане: надпись на экране — того же размера, что в нём (на телефоне не за краем)
      if (p.jingle.visible) p.jingle.setScale(Math.min(1, CLOSEUP_ZOOM / this.cameras.main.zoom));
      for (const c of [...fall.candies]) {
        const t = (now - c.born) / c.ms;
        if (t < 1) this.flyCandy(p, fall, c, t);
        else {
          this.land(p, fall, c);
          changed = true;
        }
      }
      if (fall.stage === 'pour' && fall.queue === 0 && fall.candies.length === 0) {
        this.pourDone(p);
        changed = true;
      }
      if (p.fall === fall && fall.stage === 'grow' && this.growTick(p, fall)) changed = true;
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

  /** Танец в крупном плане после конфет: начало (радость), середина в такт песни ≈3,5 с, концовка. */
  private startDance(p: Spot): void {
    const now = this.time.now;
    if (p.dance) return;
    p.hop?.stop();
    p.hop = null;
    p.react?.remove();
    p.react = null;
    const beat = danceBeatMs(TRACKS[p.g].bpm);
    const steps = danceSteps(DANCE_OF[p.g], beat);
    p.dance = {
      steps, part: 'intro', t0: now, introMs: danceIntroMs(now, this.songOf === p.g ? this.songAt : now, steps.introMs, beat),
      idx: -1, tween: null, turn: null, loops: danceLoops(steps),
    };
    this.neighbours(p);
  }

  /** Кадр танца по часам сцены: новая поза — в свой момент, сдвиг, подскок и наклон — твином до следующей. */
  private danceTick(p: Spot): void {
    const d = p.dance;
    if (!d) return;
    const now = this.time.now;
    if (d.part === 'intro' && now - d.t0 >= d.introMs) Object.assign(d, { part: 'loop', t0: d.t0 + d.introMs, idx: -1 });
    if (d.part === 'loop' && now - d.t0 >= d.steps.loopMs) {
      const n = Math.floor((now - d.t0) / d.steps.loopMs);
      d.loops -= n;
      d.t0 += n * d.steps.loopMs;
      d.idx = -1;
      if (d.loops <= 0) d.part = 'outro';
    }
    if (d.part === 'outro' && now - d.t0 >= d.steps.outroMs) {
      this.stopDance(p);
      return this.afterDance(p);
    }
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

  /** Довести начисление сразу: число — цель, конфеты убраны, мешок плотный и нужного размера. */
  private finishFall(p: Spot): void {
    const fall = p.fall;
    if (!fall) return;
    fall.timer?.remove();
    fall.pause?.remove();
    for (const c of fall.candies) c.img.destroy();
    p.fall = null;
    p.hop?.stop();
    p.hop = null;
    p.jingle.setVisible(false);
    p.front.setVisible(false);
    if (p.open) this.solidify(p);
    if (!p.dance) this.setPose(p, SNOW_POSE.stand, p.mascot.flipX, FADE.react);
    this.show(p, fall.to);
    this.placeSpot(p.g);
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
    this.host.dataset.closeup = this.shot?.group ?? '';
    this.host.dataset.shot = this.shot?.phase ?? '';
    this.host.dataset.queue = this.closeups.waiting.map((w) => w.group).join(',');
  }
}
