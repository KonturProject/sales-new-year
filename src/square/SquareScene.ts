import * as Phaser from 'phaser';
import type { Snapshot } from '@/data/api';
import { freshLine } from '@/data/metrics';
import type { LinkStatus } from '@/data/store';
import { TIER_SIZES } from '@/engine/catalog';
import { GROUPS, type GroupCode } from '@/engine/types';
import type { Hud } from '@/hud/hud';
import { screenState, type ScreenKind } from '@/hud/state';
import { SKY, skyAt } from './daytime';
import { Director } from './Director';
import { diff, viewOf, type View } from './events';
import { House } from './House';
import { DEPTH, H, W } from './layout';
import { Mascot } from './Mascot';
import { plan, type Planned } from './queue';
import { Rig } from './rig';
import { Lead, type SceneKit } from './scenes/kit';
import { morningScene } from './scenes/morning';
import { paymentScene } from './scenes/payment';
import { purchaseScene } from './scenes/purchase';
import { tierScene } from './scenes/tier';
import { weekScene } from './scenes/week';
import { loadArt, makeTextures, mascotKey, reloadLost, TEX } from './textures';
import { Tree } from './Tree';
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
}

/** Вид пересчитывается и без нового снимка: Гринч, сутки и 18:00 идут по часам. */
const TICK_MS = 30_000;
const FPS = { scene: 60, sceneLow: 30, calm: 20 };

/** Общий экран площади: снимок → вид → разница → очередь сцен; состояние всегда сходится к фактам. */
export class SquareScene extends Phaser.Scene {
  private kit!: SceneKit;
  private rig!: Rig;
  private director!: Director;
  private prev: View | null = null;
  private snapshot: Snapshot | null = null;
  private link: LinkStatus | null = null;
  private kind: ScreenKind = 'loading';

  constructor(private readonly feed: Feed, private readonly hud: Hud) {
    super('square');
  }

  preload(): void {
    loadArt(this);
  }

  create(): void {
    makeTextures(this);
    if (this.textures.exists(TEX.plaza)) this.add.image(0, 0, TEX.plaza).setOrigin(0).setDisplaySize(W, H).setDepth(DEPTH.bg);
    const tree = new Tree(this);
    const weather = new Weather(this, this.feed.low);
    const mascots = Object.fromEntries(GROUPS.map((g) => [g, new Mascot(this, g)])) as Record<GroupCode, Mascot>;
    for (const m of Object.values(mascots)) m.onStep = (x, y, dx, dy) => weather.footprint(x, y, dx, dy);
    const houses = Object.fromEntries(GROUPS.map((g) => [g, new House(this, g)])) as Record<GroupCode, House>;
    this.rig = new Rig(this.cameras.main.setRoundPixels(false), () => this.scale);
    this.rig.snap();
    this.kit = {
      scene: this, rig: this.rig, tree, weather, lead: new Lead(this), mascots, houses,
      latest: () => ({ snapshot: this.prev!.snapshot, facts: this.prev!.facts }),
      markSeen: (id) => { if ((this.feed.seen.get() ?? 0) < id) this.feed.seen.set(id); },
    };
    this.director = new Director((p) => this.play(p), () => this.settle());
    reloadLost(this, (keys) => {
      for (const g of GROUPS) if (keys.includes(mascotKey(g))) mascots[g].attach();
      if (this.prev) this.settle();
    });
    this.scale.on('resize', () => this.rig.snap());
    this.feed.onSnapshot((s) => { this.snapshot = s; this.refresh(); });
    this.feed.onLink((l) => { this.link = l; this.refresh(); });
    this.time.addEvent({ delay: TICK_MS, loop: true, callback: () => this.refresh() });
    (window as unknown as { __square: unknown }).__square = this;
    this.refresh();
  }

  /** Новый снимок, связь или тик часов: пересчитать вид и поставить сцены разницы в очередь. */
  private refresh(): void {
    const now = this.feed.now() ?? this.snapshot?.serverNow ?? null;
    const st = screenState({ snapshot: this.snapshot, link: this.link, nowIso: now });
    this.kind = st.kind;
    this.hud.state(st.kind, st.offline);
    if (!this.snapshot || !now) return;
    const view = viewOf(this.snapshot, now);
    const dayChanged = this.prev !== null && this.prev.today !== view.today;
    if (dayChanged) {
      this.director.clear();
      for (const m of Object.values(this.kit.mascots)) m.reset();
    }
    const first = this.prev === null;
    // до открытия и в смену дня — базовая линия, сцен нет
    const events = this.kind === 'before' ? [] : diff(dayChanged ? null : this.prev, view, { purchaseId: dayChanged ? null : this.feed.seen.get() });
    this.prev = view;
    if (first && this.feed.seen.get() === null) {
      const last = Math.max(0, ...this.snapshot.purchases.map((p) => p.id));
      if (last) this.feed.seen.set(last);
    }
    this.director.push(plan(events));
    this.syncWorld(null);
    if (!this.director.busy) this.settle();
  }

  /** Ёлка и вещи домиков — по фактам, кроме покупок, чья сцена впереди. */
  private syncWorld(played: number | null): void {
    const v = this.prev;
    if (!v) return;
    const pending = this.director.pending();
    if (played !== null) pending.delete(played);
    // гирлянда недели, чья сцена впереди, загорится в сцене
    const waiting = new Set(this.director.upcoming().flatMap((e) => (e.kind === 'week' ? [e.n] : [])));
    const garlands = v.facts.weeks.filter((w) => w.decided && w.winners.length && !waiting.has(w.n)).map((w) => ({ tier: w.n, winners: w.winners }));
    this.kit.tree.sync(v.facts.tree, v.grinch, garlands, pending);
    for (const g of GROUPS) this.kit.houses[g].syncThings(v.facts.groups[g].house, pending);
    this.hud.sign(v.today, TIER_SIZES.map((n, i) => (v.facts.tree.filled[i] ?? 0) / n));
    this.hud.fresh(freshLine({ at: this.feed.receivedAt(), funnelThrough: v.snapshot.funnelThrough, paymentsThrough: v.snapshot.paymentsImportedThrough }));
    const now = this.feed.now() ?? v.snapshot.serverNow;
    this.kit.weather.setSky(this.kind === 'rest' ? SKY.ночь : skyAt(now.slice(11, 16)));
  }

  /** Очередь пуста: таблички и всё остальное — ровно по фактам. */
  private settle(): void {
    const v = this.prev;
    if (!v) return;
    this.syncWorld(null);
    for (const g of GROUPS) this.kit.houses[g].syncPlate(v.facts.groups[g].balance.coins, v.facts.groups[g].wallet.percent);
  }

  private async play(p: Planned): Promise<void> {
    const e = p.event;
    if (e.kind === 'purchase') await purchaseScene(this.kit, e.purchase, e.slot, p.mode);
    else if (e.kind === 'payment') await paymentScene(this.kit, e.group);
    else if (e.kind === 'tier') await tierScene(this.kit, e.tier);
    else if (e.kind === 'week') await weekScene(this.kit, e.n, e.winners);
    else if (e.kind === 'morning') await morningScene(this.kit, e.flakes, e.keys);
    this.syncWorld(e.kind === 'purchase' ? e.purchase.id : null);
  }

  get busy(): boolean { return this.director.busy; }

  update(_: number, dt: number): void {
    this.rig.update(dt);
    this.kit.weather.update(dt);
    const loop = this.game.loop as unknown as { fpsLimit: number; _limitRate: number };
    const fps = this.director.busy ? (this.feed.low ? FPS.sceneLow : FPS.scene) : FPS.calm;
    if (loop.fpsLimit !== fps) { loop.fpsLimit = fps; loop._limitRate = 1000 / fps; }
  }
}
