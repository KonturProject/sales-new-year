import * as Phaser from 'phaser';
import type { Snapshot } from '@/data/api';
import { freshLine } from '@/data/metrics';
import type { LinkStatus } from '@/data/store';
import { isWorkingDay } from '@/engine/calendar';
import { itemByCode, TIER_SIZES } from '@/engine/catalog';
import type { GrinchState } from '@/engine/grinch';
import { GROUPS, type GroupCode } from '@/engine/types';
import type { Hud } from '@/hud/hud';
import { scrollPage } from '@/hud/scroll';
import { screenState, type ScreenKind } from '@/hud/state';
import { SKY, skyAt } from './daytime';
import { Director } from './Director';
import { diff, viewOf, type SceneEvent, type View } from './events';
import { House } from './House';
import { DEPTH, GROUP_STYLE, H, K, TREE, W, type Pt } from './layout';
import { houseAt } from './houseHit';
import { roomViewShown } from '@/room/view';
import { toyOfDayState } from '@/engine/toyOfDay';
import { silentMusic, type FinaleMusic } from './FinaleMusic';
import { FINALE_CREDITS } from './finale/music';
import { Life } from './life';
import { Party } from './Party';
import { Showcase } from './Showcase';
import { Mascot } from './Mascot';
import { openingDue } from './opening';
import { plan, type Planned } from './queue';
import { Rig } from './rig';
import { Lead, type SceneKit } from './scenes/kit';
import { openingScene, replayScene, saluteScene } from './scenes/commands';
import { garlandOffScene, returnScene, snowballScene, stealScene } from './scenes/grinch';
import { allGarlands, ceremonyScene, PICTURE_CAM } from './scenes/ceremony';
import { finalePhrase } from './finale/phrase';
import { lookOf } from './finale/looks';
import { finalSpots } from './finale/picture';
import { headcount } from './finale/kids';
import { Doors } from './Doors';
import { Kids } from './Kids';
import { People } from './People';
import { morningScene } from './scenes/morning';
import { paymentScene } from './scenes/payment';
import { purchaseScene } from './scenes/purchase';
import { tierScene } from './scenes/tier';
import type { TourStop } from './scenes/tour';
import { tourPicks } from './tour';
import { showConfig, showDue, showParts } from './show';
import { showScene } from './scenes/show';
import { shopLines } from '@/hud/shop';
import { weekScene } from './scenes/week';
import { loadArt, loadFinaleArt, makeTextures, mascotKey, reloadLost, TEX, useHalfPlaza } from './textures';
import { Tree } from './Tree';
import { SkyFx } from './SkyFx';
import { Weather } from './Weather';

/** Откуда сцена берёт данные: снимки, связь, часы сервера, память о последней показанной покупке. */
export interface Feed {
  onSnapshot(cb: (s: Snapshot) => void): void;
  onLink(cb: (l: LinkStatus) => void): void;
  now(): string | null;
  seen: { get(): number | null; set(id: number): void };
  /** когда пришёл последний ответ сервера */
  receivedAt(): Date;
  low: boolean;
  /** сборка без адреса сервера и не демо */
  unset: boolean;
  /** ускорение времени площади для проверок (`?speed=N` в демо и предпросмотре), иначе 1 */
  speed?: number;
}

/** Вид пересчитывается и без нового снимка: Гринч, сутки и 18:00 идут по часам. */
const TICK_MS = 30_000;
/**
 * Частота всегда ровная: 60 (каждое обновление экрана), в ?quality=low — 30 (через одно). 40 на экране 60 Гц ровным
 * не бывает: кадры шли бы через 1 и 2 обновления — та самая «рябь». Скрытая вкладка — 0 (rAF останавливает браузер).
 */
const FPS = { normal: 60, low: 30 };
/** Свиток: раз в 90 с на 15 с, только в покое. */
const SCROLL_EVERY_MS = 90_000;
const SCROLL_SHOW_MS = 15_000;
const OPENING_KEY = 'squareOpeningShown';
const GRINCH_KINDS: readonly SceneEvent['kind'][] = ['grinchSteal', 'grinchGarland', 'grinchReturn'];

/** Комната, открытая нажатием на домик, закрывается сама через минуту. */
const VIEW_MS = 60_000;

/** Общий экран площади: снимок → вид → разница → очередь сцен; состояние всегда сходится к фактам. */
export class SquareScene extends Phaser.Scene {
  private kit!: SceneKit;
  private rig!: Rig;
  private director!: Director;
  private prev: View | null = null;
  private snapshot: Snapshot | null = null;
  private link: LinkStatus | null = null;
  private kind: ScreenKind = 'loading';
  /** Гринч на экране: сцены меняют его в момент действия; когда очередь пуста — ровно по фактам */
  private grinchShown: GrinchState | null = null;
  private scrollN = 0;
  private life!: Life;
  /** праздник на площади после финала (спека 14.6); открыт для проверок */
  party!: Party;
  private scrollTimer: Phaser.Time.TimerEvent | null = null;
  /** когда часовой показ поставлен в очередь (ISO сервера); экран включили посреди окна показа — этот час пропускаем */
  private lastShowAt: string | null = null;
  /** только для проверок: во сколько раз ускорить минуты показа */
  showSpeed = 1;

  constructor(private readonly feed: Feed, private readonly hud: Hud, private readonly music: FinaleMusic = silentMusic) {
    super('square');
  }

  preload(): void {
    useHalfPlaza(this.feed.low);
    loadArt(this);
  }

  create(): void {
    makeTextures(this);
    // проверки: всё, что идёт по часам сцены и твинам, — в N раз быстрее
    const speed = this.feed.speed ?? 1;
    this.time.timeScale = speed;
    this.tweens.timeScale = speed;
    if (this.textures.exists(TEX.plaza)) this.add.image(0, 0, TEX.plaza).setOrigin(0).setDisplaySize(W, H).setDepth(DEPTH.bg);
    const tree = new Tree(this);
    const weather = new Weather(this, this.feed.low);
    const mascots = Object.fromEntries(GROUPS.map((g) => [g, new Mascot(this, g)])) as Record<GroupCode, Mascot>;
    for (const m of Object.values(mascots)) m.onStep = (x, y, dx, dy) => weather.footprint(x, y, dx, dy);
    const houses = Object.fromEntries(GROUPS.map((g) => [g, new House(this, g)])) as Record<GroupCode, House>;
    this.rig = new Rig(this.cameras.main.setRoundPixels(false), () => this.scale);
    this.rig.snap();
    this.kit = {
      scene: this, rig: this.rig, tree, weather, sky: new SkyFx(this, this.feed.low, tree.image), lead: new Lead(this), showcase: new Showcase(this), mascots, houses,
      people: new People(this), kids: new Kids(this, weather, new Doors(this, this.feed.low)), music: this.music, ceremony: this.hud.ceremony, stage: { lastGarland: false, star: false },
      latest: () => ({ snapshot: this.prev!.snapshot, facts: this.prev!.facts }),
      markSeen: (id) => { if ((this.feed.seen.get() ?? 0) < id) this.feed.seen.set(id); },
      showGrinch: (g) => { this.grinchShown = g; this.syncWorld(null); },
      shownGrinch: () => this.grinchShown ?? this.prev!.grinch,
      now: () => this.feed.now() ?? this.prev!.snapshot.serverNow,
      honor: (card, at) => this.hud.honor.show(card, at ? this.toScreen(at) : null),
      room: (group, o) => {
        const r = this.roomFor(group);
        return this.hud.room.show(r.v, { ...r.plate, ms: o.ms, pop: o.pop });
      },
      shop: (ms) => this.hud.shop.show(shopLines(this.prev!.snapshot, this.prev!.facts, this.waiting()), ms),
    };
    // после финала площадь стоит картиной: каток, гости и снежки не начинаются
    this.life = new Life(this.kit, () => !this.director.busy && this.prev !== null && !this.snapshot?.finale);
    this.party = new Party(this.kit, () => { const s = finalSpots(); return { ...s.mascots, ...s.people }; }, () => !this.director.busy);
    this.time.addEvent({ delay: SCROLL_EVERY_MS, loop: true, callback: () => this.showScroll() });
    this.director = new Director((p) => this.play(p), () => this.settle());
    reloadLost(this, (keys) => {
      for (const g of GROUPS) if (keys.includes(mascotKey(g))) mascots[g].attach();
      if (this.prev) this.settle();
    });
    this.scale.on('resize', () => this.rig.snap());
    // руководство смотрит, кто как обставил комнату: нажатие на домик открывает её, пока на площади нет сцены (02.12)
    this.input.on('pointerup', (p: Phaser.Input.Pointer) => {
      if (p.button !== 0) return;
      const g = this.houseUnder(p);
      if (!g) return;
      const r = this.roomFor(g);
      this.hud.room.view(r.v, { ...r.plate, ms: VIEW_MS });
    });
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => this.input.setDefaultCursor(this.houseUnder(p) ? 'pointer' : 'default'));
    this.feed.onSnapshot((s) => { this.snapshot = s; this.refresh(); });
    this.feed.onLink((l) => { this.link = l; this.refresh(); });
    this.time.addEvent({ delay: TICK_MS, loop: true, callback: () => this.refresh() });
    (window as unknown as { __square: unknown }).__square = this;
    this.refresh();
  }

  /** Новый снимок, связь или тик часов: пересчитать вид и поставить сцены разницы в очередь. */
  /** Для проверок: сцен нет, каждый маскот дома или занят жизнью площади (каток, гости, снежки). */
  get settledForChecks(): boolean {
    return !this.director.busy && Object.values(this.kit.mascots).every((m) => this.atRest(m) || this.life.holds(m) || this.party.holds(m.group));
  }

  private refresh(): void {
    const now = this.feed.now() ?? this.snapshot?.serverNow ?? null;
    const st = screenState({ snapshot: this.snapshot, link: this.link, nowIso: now, unset: this.feed.unset });
    this.kind = st.kind;
    this.hud.state(st.kind, st.offline);
    if (!this.snapshot || !now) return;
    const view = viewOf(this.snapshot, now);
    const dayChanged = this.prev !== null && this.prev.today !== view.today;
    if (dayChanged) {
      this.director.clear();
      // финальная картина стоит и через смену дня (31.12, 01.01): маскоты не убегают домой
      if (!this.snapshot.finale) for (const m of Object.values(this.kit.mascots)) m.reset();
    }
    const first = this.prev === null;
    // до открытия и в смену дня — базовая линия, сцен нет
    const events = this.kind === 'before' ? [] : diff(dayChanged ? null : this.prev, view, { purchaseId: dayChanged ? null : this.feed.seen.get() });
    if (this.kind === 'game' && openingDue(now, view.facts.rank.cfg.startDate, this.openingShown())) {
      this.markOpening(view.today);
      events.push({ kind: 'command', command: 'opening', group: null });
    }
    // Гринч на экране: пока его сцены впереди — прежний, иначе — по фактам
    // финал: украденное возвращает Гринч в шаге 4 церемонии — до того игрушки ещё у него
    if (!this.director.busy) this.grinchShown = events.some((e) => GRINCH_KINDS.includes(e.kind) || e.kind === 'finale') ? this.prev?.grinch ?? view.grinch : view.grinch;
    if (events.length) this.hideScroll();
    // часовой показ — только когда площадь свободна; ставим один раз: час запомнен в момент постановки
    if (first) this.lastShowAt = now;
    const working = this.kind === 'game' && !this.snapshot.finale && isWorkingDay(view.today, view.facts.rank.cfg);
    if (!events.length && !this.director.busy && showDue(now, this.lastShowAt, working, showConfig(this.snapshot.show))) {
      this.lastShowAt = now;
      this.hideScroll();
      events.push({ kind: 'show' });
    }
    this.prev = view;
    if (first && this.feed.seen.get() === null) {
      const last = Math.max(0, ...this.snapshot.purchases.map((p) => p.id));
      if (last) this.feed.seen.set(last);
    }
    this.director.push(plan(events));
    this.syncWorld(null);
    if (!this.director.busy) this.settle(first);
  }

  /** Домик под курсором — только когда площадь свободна (сцена важнее просмотра). */
  private houseUnder(p: Phaser.Input.Pointer): GroupCode | null {
    if (!this.prev || this.director.busy || this.hud.room.open) return null;
    const w = this.cameras.main.getWorldPoint(p.x, p.y);
    // таблички — как они стоят на площади (их размер зависит от названия группы)
    const plates = Object.fromEntries(GROUPS.map((g) => {
      const b = this.kit.houses[g].plate.getBounds();
      return [g, { x0: b.left / K, y0: b.top / K, x1: b.right / K, y1: b.bottom / K }];
    }));
    return houseAt(w.x / K, w.y / K, plates);
  }

  /** Комната группы как её видно сейчас (без покупок, чья сцена ещё в очереди) и табличка над ней. */
  private roomFor(group: GroupCode) {
    const v = roomViewShown(this.prev!.snapshot.purchases ?? [], this.prev!.facts, group, this.waiting());
    return { v, plate: { title: `${group} · ${GROUP_STYLE[group].name} — комната`, sub: `обставлено ${v.filled} из 10`, mascot: group } };
  }

  /** Покупки, чья сцена ещё в очереди (играющая сейчас покупка — уже видна): их не показывают комната и лавка. */
  private waiting(): Set<number> {
    const pending = this.director.pending();
    const now = this.director.playing();
    if (now?.kind === 'purchase') pending.delete(now.purchase.id);
    return pending;
  }

  /** Ёлка и вещи домиков — по фактам, кроме покупок, чья сцена впереди. */
  private syncWorld(played: number | null): void {
    const v = this.prev;
    if (!v) return;
    const pending = this.director.pending();
    if (played !== null) pending.delete(played);
    // гирлянда недели, чья сцена впереди, загорится в сцене
    const waiting = new Set(this.director.upcoming().flatMap((e) => (e.kind === 'week' ? [e.n] : [])));
    // звезда — после финала, когда её надели (сцена впереди или идёт — без звезды до шага 6: `stage.star`)
    const putting = [this.director.playing(), ...this.director.upcoming()].some((e) => e?.kind === 'finale' || (e?.kind === 'command' && e.command === 'finale'));
    const finale = !!v.snapshot.finale;
    let garlands = v.facts.weeks.filter((w) => w.decided && w.winners.length && !waiting.has(w.n)).map((w) => ({ tier: w.n, winners: w.winners }));
    // после финала горят все гирлянды (без победителя недели — во всех цветах); последняя — с шага 4 церемонии
    if (finale) garlands = allGarlands(v.facts).filter((g) => !putting || this.kit.stage.lastGarland || g.tier !== v.facts.weeks.length);
    // образы троих людей финала (спека 14.11) — из снимка, меняются на месте; листы финала — только после финала
    const look = lookOf(v.snapshot.finaleLook);
    if (v.snapshot.finale) loadFinaleArt(this, look, () => { this.kit.people.setLook(lookOf(this.prev?.snapshot.finaleLook)); this.kit.kids.attach(); });
    this.kit.people.setLook(look);
    const staffName = new Map(v.snapshot.staff.map((e) => [e.id, e.name]));
    this.kit.tree.nameOf = (id) => staffName.get(id) ?? null;
    this.kit.tree.sync(v.facts.tree, this.grinchShown ?? v.grinch, garlands, pending, finale && (!putting || this.kit.stage.star));
    this.syncShowcase(pending);
    this.hud.sign(v.today, TIER_SIZES.map((n, i) => (v.facts.tree.filled[i] ?? 0) / n));
    this.hud.fresh(freshLine({ at: this.feed.receivedAt(), funnelThrough: v.snapshot.funnelThrough, paymentsThrough: v.snapshot.paymentsImportedThrough }));
    const now = this.feed.now() ?? v.snapshot.serverNow;
    // финал — ночь до января; церемония сама уводит небо в ночь
    this.kit.weather.setSky(finale || this.kind === 'rest' ? SKY.ночь : skyAt(now.slice(11, 16)));
    if (finale) this.hideScroll();
    if (finale && !putting) this.picture(v);
    else if (!finale) this.unpicture();
  }

  /** Финальная картина без сцены (перезагрузка, после церемонии, до января): люди, малыши, фраза, кадр. */
  private picture(v: View): void {
    const { people, kids, lead, ceremony } = this.kit;
    // люди на местах один раз: дальше они ходят в празднике, каждый тик их не возвращаем
    if (!people.visible) people.placeAll(finalSpots().people);
    kids.placeAll(headcount(v.snapshot.staff, v.snapshot.finale!.cutoff));
    lead.hide(true);
    ceremony.phrase(finalePhrase(v.snapshot.finaleText));
    ceremony.credits(FINALE_CREDITS);
    ceremony.act('picture');
    if (!this.director.busy) this.rig.look(PICTURE_CAM.x, PICTURE_CAM.y, PICTURE_CAM.zoom, 2);
    this.party.start();
  }

  /** Финал отменили: картина уходит, Круэлла снова у прилавка. */
  private unpicture(): void {
    const { people, kids, lead, ceremony } = this.kit;
    this.party.stop();
    this.kit.music.stop(800);
    // финал отменили: следующая церемония снова начнёт без звезды и последней гирлянды
    this.kit.stage.star = false;
    this.kit.stage.lastGarland = false;
    if (!people.visible && !document.body.dataset.finaleAct) return;
    people.hideAll();
    kids.hideAll();
    lead.hide(false);
    ceremony.clear();
    this.rig.wide();
  }

  /** Где маскоту стоять в покое: дома, после финала — на месте полукруга. */
  private restOf(m: Mascot): Pt {
    return this.snapshot?.finale ? finalSpots().mascots[m.group] : m.home;
  }

  private atRest(m: Mascot): boolean {
    const p = this.restOf(m);
    return Math.hypot(m.x - p.x, m.y - p.y) < 4 && m.lift === 0;
  }

  /** Витрина Круэллы: игрушка дня в продаже — на витрине; покупка, чья сцена впереди, витрину ещё не опустошает. */
  private syncShowcase(pending: ReadonlySet<number>): void {
    const v = this.prev;
    if (!v) return;
    const now = this.feed.now() ?? v.snapshot.serverNow;
    const date = now.slice(0, 10);
    const cfg = v.facts.rank.cfg;
    const working = this.kind === 'game' && date >= cfg.startDate && date <= cfg.endDate && !cfg.nonWorking.includes(date) && !v.snapshot.finale;
    this.kit.showcase.sync(toyOfDayState({
      purchases: v.snapshot.purchases.filter((p) => !pending.has(p.id)), date, time: now.slice(11, 16), working, overrides: v.snapshot.toyOfDay ?? {},
    }));
  }

  /** Для проверок: витрина Круэллы. */
  get showcase(): Showcase { return this.kit.showcase; }

  /**
   * Очередь пуста: таблички и всё остальное — ровно по фактам. `instant` — базовая линия (первый снимок): после финала
   * маскоты сразу на местах картины, без пробежки.
   */
  private settle(instant = false): void {
    const v = this.prev;
    if (!v) return;
    this.grinchShown = v.grinch;
    this.syncWorld(null);
    // страховка: очередь пуста, а кто-то не на месте (его сцену прервали) — идёт туда сам: домой, после финала — в полукруг
    for (const m of Object.values(this.kit.mascots)) {
      // за делом жизни площади (каток, гости, снежки) — не гоним: дело само вернёт его домой
      if (this.atRest(m) || this.life?.holds(m) || this.party?.holds(m.group)) continue;
      const to = this.restOf(m);
      const face = () => { if (v.snapshot.finale) m.face(to.x < TREE.cx * K ? 1 : -1); };
      const t = m.own();
      m.depthOverride = null;
      m.lift = 0;
      if (instant && v.snapshot.finale) {
        m.x = to.x;
        m.y = to.y;
        m.idle();
        face();
        m.sync();
        continue;
      }
      void m.go([to], 420, t).then(() => { if (m.owns(t)) { m.idle(); face(); } });
    }
    for (const g of GROUPS) this.kit.houses[g].syncPlate(v.facts.groups[g].balance.coins, v.facts.groups[g].wallet.percent);
  }

  private async play(p: Planned): Promise<void> {
    const e = p.event;
    // открытая по нажатию комната уступает место сцене
    this.hud.room.closeView();
    if (e.kind === 'purchase') await purchaseScene(this.kit, e.purchase, e.slot, p.mode);
    else if (e.kind === 'payment') {
      await paymentScene(this.kit, e.group);
      // соседи поздравляют, гость приходит кружиться — как только площадь свободна (замечание РГ 30.11)
      this.life.celebrate(e.group);
    }
    else if (e.kind === 'tier') await tierScene(this.kit, e.tier);
    else if (e.kind === 'week') await weekScene(this.kit, e.n, e.winners);
    else if (e.kind === 'morning') await morningScene(this.kit, e.flakes, e.keys);
    else if (e.kind === 'grinchSteal') await stealScene(this.kit, e.purchaseId);
    else if (e.kind === 'grinchGarland') await garlandOffScene(this.kit, e.tier);
    else if (e.kind === 'grinchReturn') await returnScene(this.kit, e.hero);
    else if (e.kind === 'command') {
      if (e.command === 'replay') await replayScene(this.kit);
      else if (e.command === 'salute') await saluteScene(this.kit);
      else if (e.command === 'snowball') await snowballScene(this.kit, e.group);
      else if (e.command === 'opening') await openingScene(this.kit);
      else if (e.command === 'finale') await ceremonyScene(this.kit, true);
      // пульт: показ по кнопке — её части при любых флажках расписания
      else if (e.command === 'showAll' || e.command === 'showRooms' || e.command === 'showTour') {
        await showScene(this.kit, this.tourStops(), showParts(showConfig(this.prev!.snapshot.show), e.command), this.showSpeed);
      }
    } else if (e.kind === 'finale') await ceremonyScene(this.kit, false);
    // часовой показ не прерывается: сцены, вставшие в очередь, играют после него
    else if (e.kind === 'show') await showScene(this.kit, this.tourStops(), showParts(showConfig(this.prev!.snapshot.show)), this.showSpeed);
    this.syncWorld(e.kind === 'purchase' ? e.purchase.id : null);
  }

  /** Остановки облёта: именные игрушки, которые сейчас висят на экране (не унесены Гринчем), с запиской — первыми. */
  private tourStops(): TourStop[] {
    const v = this.prev;
    if (!v) return [];
    const stolen = new Set((this.grinchShown ?? v.grinch).stolen);
    const staff = new Map(v.snapshot.staff.map((e) => [e.id, e]));
    const hung = v.facts.tree.hung.filter((h) => h.employeeId !== null && staff.has(h.employeeId) && !stolen.has(h.purchaseId) && this.kit.tree.isShown(h.purchaseId));
    const note = new Map(v.snapshot.purchases.map((p) => [p.id, (p.note ?? '').trim()]));
    return tourPicks(hung, v.snapshot.purchases).map((id) => {
      const h = hung.find((x) => x.purchaseId === id)!;
      const e = staff.get(h.employeeId!)!;
      return { purchaseId: id, slot: h.slot, name: e.shortName || e.name, group: h.group, toy: itemByCode(h.item)?.name ?? 'игрушка', note: note.get(id) ?? '' };
    });
  }

  /** Точка мира → точка окна (px): откуда слетает свиток облёта. */
  private toScreen(p: { x: number; y: number }): { x: number; y: number } {
    const cam = this.cameras.main;
    const r = this.game.canvas.getBoundingClientRect();
    const k = r.width / this.scale.width;
    return { x: r.left + (p.x - cam.worldView.x) * cam.zoom * k, y: r.top + (p.y - cam.worldView.y) * cam.zoom * k };
  }

  get busy(): boolean { return this.director.busy; }

  /** Сколько раз сцена обновилась (замер частоты в tools/perf.mjs). */
  ticks = 0;

  /** Свиток на 15 с: в покое и когда есть данные; событие его убирает. */
  showScroll(): void {
    const v = this.prev;
    // после финала — праздник без свитка «Герои дня» (часового показа после финала нет, спека 10)
    if (!v || this.director.busy || this.kind === 'loading' || this.kind === 'key' || v.snapshot.finale) return;
    this.hud.scroll.show(scrollPage(this.scrollN++, v.snapshot, v.facts));
    this.scrollTimer?.remove();
    this.scrollTimer = this.time.delayedCall(SCROLL_SHOW_MS, () => this.hideScroll());
  }

  private hideScroll(): void {
    this.scrollTimer?.remove();
    this.scrollTimer = null;
    if (this.hud.scroll.open) this.hud.scroll.hide();
  }

  private openingShown(): string | null {
    try { return localStorage.getItem(OPENING_KEY); } catch { return null; }
  }

  private markOpening(day: string): void {
    try { localStorage.setItem(OPENING_KEY, day); } catch { /* приватное окно: покажет ещё раз после перезагрузки */ }
  }

  update(_: number, dt: number): void {
    this.ticks++;
    const k = this.feed.speed ?? 1;
    this.rig.update(dt * k);
    this.kit.weather.update(dt * k);
    this.kit.sky.update(dt * k);
    this.kit.kids.update(dt * k, this.party.active && !this.director.busy);
    const loop = this.game.loop as unknown as { fpsLimit: number; _limitRate: number };
    const fps = this.feed.low ? FPS.low : FPS.normal;
    if (loop.fpsLimit !== fps) { loop.fpsLimit = fps; loop._limitRate = 1000 / fps; }
  }
}
