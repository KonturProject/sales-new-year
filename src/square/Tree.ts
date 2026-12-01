import * as Phaser from 'phaser';
import { itemByCode, slotsOfTier, TIER_SIZES, TIERS } from '@/engine/catalog';
import type { GrinchState } from '@/engine/grinch';
import type { Hung, TreeState } from '@/engine/tree';
import type { GroupCode } from '@/engine/types';

/** Горящая гирлянда недели: ярус = номер недели, цвет — победителей. */
export interface Garland { tier: number; winners: readonly GroupCode[] }
import { garlandColors } from './garland';
import { giftSpots, HEAP_SPOT } from './gifts';
import { DEPTH, GROUP_STYLE, K, LEVER, P, TOY_SIZE, TREE, type Pt } from './layout';
import { treeSlots } from './slots';
import { hasFrame, segment, TEX, TEXEL } from './textures';

const hex = (c: string) => Phaser.Display.Color.HexStringToColor(c).color;
/** Высота звезды на макушке в мире. */
const STAR_H = 96;

interface Shown { purchaseId: number; toy: Phaser.GameObjects.Image; bow: Phaser.GameObjects.Image; sock: Phaser.GameObjects.Image | null; ribbon: Phaser.GameObjects.Text | null; employeeId: string | null }

/**
 * Лента под именной игрушкой — фамилия. 66 фамилий на ёлке не помещаются без наложения, поэтому видны только ленты, не
 * задевающие соседей, и набор сменяется каждые `RIBBON_TURN_MS`: каждая фамилия показывается примерно раз в полминуты.
 * Полное «Фамилия И.» с запиской — в облёте ёлки и в свитке «Игрушки в честь…».
 */
const RIBBON_TURN_MS = 6000;
const RIBBON_STYLE = {
  fontFamily: "'Nunito Variable', Nunito, 'Trebuchet MS', sans-serif", fontSize: '22px', fontStyle: '800', color: '#fff6e2',
  backgroundColor: '#6b2418d9', padding: { x: 6, y: 1 }, resolution: 1,
} as const;

/** Ёлка: 66 мест (те же, что на странице РГ), игрушки с бантом группы, носки на месте украденных, гирлянды, звезда, подарки. */
export class Tree {
  readonly image: Phaser.GameObjects.Image;
  private readonly slots: Pt[] = [];
  private readonly shown = new Map<number, Shown>();
  private readonly garlands = new Map<number, Phaser.GameObjects.GameObject[]>();
  private gifts: Phaser.GameObjects.Image[] = [];
  private heapLabel: Phaser.GameObjects.Text | null = null;
  private giftSig = '';
  /** звезда на макушке: её надевает победитель в финале, до финала её нет */
  private readonly star: Phaser.GameObjects.Image | null;
  private readonly starGlow: Phaser.GameObjects.Image | null;
  private readonly top: Pt;
  private readonly lever: Phaser.GameObjects.Image | null;
  private starOn = false;
  private readonly scale: number;
  /** ФИО сотрудника по id (из штата снимка, уволенные тоже): лента остаётся, даже если человек ушёл */
  nameOf: (employeeId: string) => string | null = () => null;
  /** когда лента показывалась последний раз (номер смены): дольше всех не показанные идут первыми */
  private readonly ribbonTurn = new Map<number, number>();
  private turn = 0;
  /** облёт ёлки: у этой игрушки открыт свиток — её лента спрятана и в смену лент не идёт */
  private spot: number | null = null;

  constructor(private readonly scene: Phaser.Scene) {
    const base = P(TREE.cx, TREE.baseY);
    scene.add.image(base.x, base.y - 120, 'shadow').setScale(7.6 * TEXEL.shadow, 2.2 * TEXEL.shadow).setAlpha(0.5).setDepth(DEPTH.pool - 1);
    scene.add.image(base.x, base.y - 84, 'mound').setDepth(DEPTH.pool - 2).setScale(1.22 * TEXEL.mound, 1.06 * TEXEL.mound);
    const src = scene.textures.get(TEX.tree).getSourceImage() as HTMLImageElement;
    const c = document.createElement('canvas');
    c.width = src.width;
    c.height = src.height;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(src, 0, 0);
    const px = ctx.getImageData(0, 0, c.width, c.height).data;
    const solid = (x: number, y: number) => x >= 0 && y >= 0 && x < c.width && y < c.height && px[(y * c.width + x) * 4 + 3]! > 200;
    const rowHas = (y: number) => { for (let x = 0; x < c.width; x += 2) if (solid(x, y)) return true; return false; };
    let top = 0;
    let bottom = c.height - 1;
    while (top < bottom && !rowHas(top)) top++;
    while (bottom > top && !rowHas(bottom)) bottom--;
    this.scale = (TREE.height * K) / (bottom - top);
    this.image = scene.add.image(base.x, base.y, TEX.tree).setOrigin(0.5, bottom / c.height).setScale(this.scale).setDepth(TREE.footY * K);
    scene.time.addEvent({ delay: RIBBON_TURN_MS, loop: true, callback: () => void this.turnRibbons() });
    for (const p of treeSlots({ width: c.width, height: c.height, solid })) {
      this.slots.push({ x: base.x + (p.x - c.width / 2) * this.scale, y: base.y + (p.y - bottom) * this.scale });
    }
    // макушка: середина силуэта чуть ниже кончика
    const tipRow = top + 6;
    const xs: number[] = [];
    for (let x = 0; x < c.width; x++) if (solid(x, tipRow)) xs.push(x);
    const tipX = xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : c.width / 2;
    this.top = { x: base.x + (tipX - c.width / 2) * this.scale, y: base.y + (top - bottom) * this.scale };
    const lever = P(LEVER.x, LEVER.y);
    this.lever = hasFrame(scene, TEX.things, 'lever')
      ? scene.add.image(lever.x, lever.y, TEX.things, 'lever').setOrigin(0.5, 0.95).setDepth(lever.y).setScale(110 / 170)
      : null;
    this.starGlow = scene.add.image(this.top.x, this.top.y - 30, 'halo').setBlendMode(Phaser.BlendModes.ADD).setTint(0xffd35c)
      .setDepth(DEPTH.halo).setScale(1.1 * TEXEL.halo).setAlpha(0).setVisible(false);
    this.star = hasFrame(scene, TEX.things, 'star')
      ? scene.add.image(this.top.x, this.top.y + 14, TEX.things, 'star').setOrigin(0.5, 0.9).setDepth(this.depth + 3).setScale(STAR_H / 190).setVisible(false)
      : null;
  }

  /** Место на ёлке по номеру 1..66. */
  slot(n: number): Pt { return this.slots[n - 1] ?? this.slots[0]!; }
  get slotCount(): number { return this.slots.length; }
  get depth(): number { return this.image.depth; }

  /** Где встать у заборчика, чтобы дотянуться до места. */
  standFor(n: number): Pt {
    const s = this.slot(n);
    return { x: Phaser.Math.Clamp(s.x, P(TREE.minX, 0).x, P(TREE.maxX, 0).x), y: TREE.standY * K };
  }

  /** Состояние ёлки по фактам; `pending` — покупки, чья сцена ещё не сыграна (их игрушек пока нет). */
  sync(t: TreeState, grinch: GrinchState, garlands: readonly Garland[], pending: ReadonlySet<number>, starOn: boolean): void {
    const keep = new Set<number>();
    for (const h of t.hung) {
      if (pending.has(h.purchaseId)) continue;
      keep.add(h.purchaseId);
      if (!this.shown.has(h.purchaseId)) this.place(h, false);
      else {
        // лента — по фактам: посвящение у записи поменялось (правка) — лента тоже
        const s = this.shown.get(h.purchaseId)!;
        if (s.employeeId !== h.employeeId) { s.ribbon?.destroy(); s.ribbon = null; s.employeeId = h.employeeId; }
        this.ensureRibbon(s);
      }
    }
    for (const [id, s] of this.shown) {
      if (keep.has(id)) continue;
      s.toy.destroy(); s.bow.destroy(); s.sock?.destroy(); s.ribbon?.destroy();
      this.shown.delete(id);
      this.ribbonTurn.delete(id);
    }
    for (const [id, s] of this.shown) this.setStolen(s, grinch.stolen.includes(id));
    this.syncGarlands(garlands, grinch.garlandOff);
    this.syncGifts(t.gifts.filter((g) => !pending.has(g.purchaseId)));
    this.syncStar(starOn);
  }

  fullTiers(t: TreeState): number { return TIERS.filter((x) => (t.filled[x - 1] ?? 0) >= TIER_SIZES[x - 1]!).length; }

  /** Повесить игрушку: в сцене — с качанием и бантом, в базовой линии — сразу. */
  place(h: Hung, animate: boolean): void {
    const art = itemByCode(h.item)?.art;
    const at = this.slot(h.slot);
    if (!art || !hasFrame(this.scene, TEX.toys, art)) return;
    const d = this.depth + 1 + h.slot * 0.01;
    const toy = this.scene.add.image(at.x, at.y, TEX.toys, art).setOrigin(0.5, 0.06).setDepth(d);
    toy.setScale(TOY_SIZE / toy.frame.height);
    const bow = this.scene.add.image(at.x, at.y + 6, 'bow').setTint(hex(GROUP_STYLE[h.group].color)).setScale(0.52).setDepth(d + 0.005);
    const old = this.shown.get(h.purchaseId);
    old?.toy.destroy(); old?.bow.destroy(); old?.ribbon?.destroy();
    const shown: Shown = { purchaseId: h.purchaseId, toy, bow, sock: null, ribbon: null, employeeId: h.employeeId };
    this.shown.set(h.purchaseId, shown);
    this.ensureRibbon(shown);
    if (animate) {
      toy.setRotation(0.5);
      this.scene.tweens.add({ targets: toy, rotation: 0, duration: 1900, ease: 'Elastic.out' });
      this.scene.tweens.add({ targets: bow, scale: { from: 0.1, to: 0.52 }, duration: 360, ease: 'Back.out' });
      this.scene.tweens.add({ targets: this.image, rotation: { from: 0.006, to: 0 }, duration: 900, ease: 'Elastic.out' });
    }
  }

  isShown(purchaseId: number): boolean { return this.shown.has(purchaseId); }

  /** Облёт ёлки: у игрушки открыт свиток — прячем её ленту, пока он открыт; `null` — ленты снова как обычно. */
  spotlight(purchaseId: number | null): void {
    this.spot = purchaseId;
    const r = purchaseId === null ? null : this.shown.get(purchaseId)?.ribbon;
    if (!r) return;
    this.scene.tweens.killTweensOf(r);
    r.setAlpha(0).setVisible(false);
  }

  /** Лента с фамилией под именной игрушкой; имя появилось позже (штат догрузился) — лента тоже. */
  private ensureRibbon(s: Shown): void {
    if (s.ribbon || !s.employeeId) return;
    const full = this.nameOf(s.employeeId);
    const surname = full?.trim().split(/\s+/)[0];
    if (!surname) return;
    s.ribbon = this.scene.add.text(s.toy.x, s.toy.y + TOY_SIZE * 0.96, surname, RIBBON_STYLE).setOrigin(0.5, 0).setDepth(this.depth + 2.5).setAlpha(0).setVisible(false);
    this.ribbonTurn.set(s.purchaseId, -1);
  }

  /**
   * Следующая смена лент: дольше всех не показанные — первыми, берём ленту, если она не задевает уже взятые.
   * Возвращает номера покупок, чьи ленты теперь видны.
   */
  turnRibbons(animate = true): number[] {
    this.turn++;
    const all = [...this.shown.values()].filter((s) => s.ribbon && s.toy.visible && s.purchaseId !== this.spot);
    all.sort((a, b) => (this.ribbonTurn.get(a.purchaseId) ?? -1) - (this.ribbonTurn.get(b.purchaseId) ?? -1) || a.purchaseId - b.purchaseId);
    const taken: Phaser.Geom.Rectangle[] = [];
    const on = new Set<number>();
    for (const s of all) {
      const b = s.ribbon!.getBounds();
      const pad = new Phaser.Geom.Rectangle(b.x - 6, b.y - 2, b.width + 12, b.height + 4);
      if (taken.some((r) => Phaser.Geom.Intersects.RectangleToRectangle(r, pad))) continue;
      taken.push(pad);
      on.add(s.purchaseId);
      this.ribbonTurn.set(s.purchaseId, this.turn);
    }
    // скрытая лента не рисуется вовсе (setVisible): прозрачные тексты — отдельные текстуры, они рвали пакетную отрисовку
    for (const s of all) {
      const r = s.ribbon!;
      const show = on.has(s.purchaseId);
      this.scene.tweens.killTweensOf(r);
      if (show) r.setVisible(true);
      if (!animate) { r.setAlpha(show ? 1 : 0).setVisible(show); continue; }
      if (show === (r.alpha > 0.5) && r.visible === show) continue;
      this.scene.tweens.add({ targets: r, alpha: show ? 1 : 0, duration: 450, onComplete: () => { if (!show) r.setVisible(false); } });
    }
    return [...on];
  }

  /** Прямоугольники видимых лент в мире (для проверок раскладки). */
  ribbonBoxes(): { x: number; y: number; w: number; h: number }[] {
    return [...this.shown.values()].flatMap((s) => {
      if (!s.ribbon?.visible || s.ribbon.alpha < 0.5) return [];
      const b = s.ribbon.getBounds();
      return [{ x: b.x, y: b.y, w: b.width, h: b.height }];
    });
  }

  /** Где встать маскоту, чтобы дёрнуть рубильник. */
  get leverStand(): Pt { return { x: (this.lever?.x ?? 0) - 64, y: (this.lever?.y ?? 0) + 6 }; }

  /** Дёрнуть рубильник: ручка уходит вниз и возвращается. */
  pullLever(): Promise<void> {
    if (!this.lever) return Promise.resolve();
    return new Promise((resolve) => this.scene.tweens.add({ targets: this.lever, angle: 28, duration: 260, yoyo: true, hold: 600, ease: 'Back.in', onComplete: () => resolve() }));
  }

  /** Сцена недели: гирлянда яруса загорается бегущими огнями. */
  lightGarland(tier: number, winners: readonly GroupCode[]): void {
    for (const o of this.garlands.get(tier) ?? []) o.destroy();
    this.garlands.set(tier, this.drawGarland(tier, winners, true));
  }

  /** Сколько подарков сейчас под ёлкой (по одному и в горке). */
  get giftCount(): number { return this.giftSig ? this.giftSig.split(',').length : 0; }

  private setStolen(s: Shown, stolen: boolean): void {
    s.toy.setVisible(!stolen);
    s.bow.setVisible(!stolen);
    if (stolen) s.ribbon?.setVisible(false);
    if (stolen && !s.sock && hasFrame(this.scene, TEX.things, 'sock')) {
      s.sock = this.scene.add.image(s.toy.x, s.toy.y, TEX.things, 'sock').setOrigin(0.5, 0.06).setDepth(s.toy.depth);
      s.sock.setScale((TOY_SIZE * 1.05) / s.sock.frame.height);
    }
    s.sock?.setVisible(stolen);
  }

  private syncGarlands(lit: readonly Garland[], off: number | null): void {
    for (const tier of TIERS) {
      const g = lit.find((x) => x.tier === tier);
      const on = g !== undefined;
      if (g && !this.garlands.has(tier)) this.garlands.set(tier, this.drawGarland(tier, g.winners));
      if (!on && this.garlands.has(tier)) { for (const o of this.garlands.get(tier)!) o.destroy(); this.garlands.delete(tier); }
      const dark = off === tier;
      for (const o of this.garlands.get(tier) ?? []) {
        if (o instanceof Phaser.GameObjects.Image && o.texture.key === 'halo') o.setVisible(!dark);
        if (o instanceof Phaser.GameObjects.Image && o.texture.key === 'bulb') o.setAlpha(dark ? 0.45 : 1);
      }
    }
  }

  /**
   * Гирлянда яруса: провод с провисом над верхним рядом яруса (между ярусами, поверх игрушек), лампочки и свет вокруг.
   */
  drawGarland(tier: number, winners: readonly GroupCode[], lightUp = false): Phaser.GameObjects.GameObject[] {
    const pts = slotsOfTier(tier as 1).map((n) => this.slot(n));
    const y = Math.min(...pts.map((p) => p.y)) - 16;
    const a = { x: Math.min(...pts.map((p) => p.x)) - 18, y: y - 8 };
    const b = { x: Math.max(...pts.map((p) => p.x)) + 18, y: y - 8 };
    const sag = 30;
    const at = (u: number) => ({ x: a.x + (b.x - a.x) * u, y: a.y + Math.sin(u * Math.PI) * sag });
    // провод — отрезками-картинками (Graphics пересчитывался бы каждый кадр)
    const out: Phaser.GameObjects.GameObject[] = [];
    for (let i = 1; i <= 16; i++) out.push(segment(this.scene, at((i - 1) / 16), at(i / 16), 5, 0x1f3b22).setDepth(this.depth + 2));
    const n = Math.max(4, Math.round((b.x - a.x) / 52));
    const colors = garlandColors(winners, n + 1);
    for (let i = 0; i <= n; i++) {
      const p = at(i / n);
      const col = colors[i]!;
      const bulb = this.scene.add.image(p.x, p.y + 14, 'bulb').setDepth(this.depth + 2.1).setTint(col).setScale(1.35);
      const h = this.scene.add.image(p.x, p.y + 14, 'halo').setBlendMode(Phaser.BlendModes.ADD).setTint(col).setDepth(DEPTH.halo).setScale(0.42 * TEXEL.halo).setAlpha(0.55);
      const glow = () => this.scene.tweens.add({ targets: h, alpha: 0.25, duration: 1500, yoyo: true, repeat: -1, delay: (i % 3) * 500 });
      if (lightUp) {
        // лампочки бегут слева направо
        bulb.setScale(0);
        h.setAlpha(0);
        this.scene.tweens.add({ targets: bulb, scale: 1.35, delay: i * 90, duration: 240, ease: 'Back.out' });
        this.scene.tweens.add({ targets: h, alpha: 0.8, delay: i * 90, duration: 240, onComplete: glow });
      } else glow();
      out.push(bulb, h);
    }
    return out;
  }

  private syncGifts(gifts: TreeState['gifts']): void {
    const sig = gifts.map((g) => g.purchaseId).join(',');
    if (sig === this.giftSig) return;
    this.giftSig = sig;
    for (const g of this.gifts) g.destroy();
    this.heapLabel?.destroy();
    this.heapLabel = null;
    const { shown, heap } = giftSpots(gifts.length);
    this.gifts = shown.map((p, i) => this.giftImage(p, gifts[i]!.item, gifts[i]!.group)).filter((x): x is Phaser.GameObjects.Image => x !== null);
    if (heap > 0) {
      for (let i = 0; i < 6; i++) {
        const g = this.giftImage({ x: HEAP_SPOT.x + ((i % 3) - 1) * 40, y: HEAP_SPOT.y - Math.floor(i / 3) * 34 }, 102, 'СР1');
        if (g) this.gifts.push(g.setDepth(HEAP_SPOT.y + 10 - i));
      }
      this.heapLabel = this.scene.add.text(HEAP_SPOT.x, HEAP_SPOT.y - 112, `+${heap}`, {
        fontFamily: "'Nunito Variable', Nunito, 'Trebuchet MS', sans-serif", fontSize: '30px', fontStyle: '900', color: '#fff3dc', stroke: '#4a2c1c', strokeThickness: 6,
      }).setOrigin(0.5).setDepth(HEAP_SPOT.y + 20).setData('n', heap);
    }
  }

  giftImage(p: Pt, item: number, group: GroupCode): Phaser.GameObjects.Image | null {
    const art = itemByCode(item)?.art ?? 'gift-m';
    if (!hasFrame(this.scene, TEX.things, art)) return null;
    const img = this.scene.add.image(p.x, p.y, TEX.things, art).setOrigin(0.5, 0.92).setDepth(p.y);
    const size = art === 'gift-l' ? 74 : art === 'gift-s' ? 46 : 60;
    img.setScale(size / img.frame.height);
    img.setData('group', group);
    return img;
  }

  /** Звезда на макушке — после финала (её надел победитель); до финала макушка пустая. */
  private syncStar(on: boolean): void {
    if (on === this.starOn || !this.star) return;
    this.starOn = on;
    this.star.setVisible(on).setScale(STAR_H / 190).setAngle(0);
    if (this.starGlow) {
      this.scene.tweens.killTweensOf(this.starGlow);
      this.starGlow.setVisible(on).setAlpha(on ? 0.7 : 0);
      if (on) this.scene.tweens.add({ targets: this.starGlow, alpha: 0.35, duration: 1400, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    }
  }

  /** Финал: звезду надели — она встаёт на макушку с качанием и загорается. */
  async putStar(): Promise<void> {
    if (!this.star) return;
    this.syncStar(true);
    const k = STAR_H / 190;
    this.star.setScale(k * 1.6).setAngle(-25);
    await new Promise<void>((resolve) => this.scene.tweens.add({ targets: this.star, scale: k, angle: 0, duration: 900, ease: 'Elastic.out', onComplete: () => resolve() }));
  }

  /** Повтор церемонии: звезду снимают, чтобы надеть снова. */
  takeStar(): void { this.syncStar(false); }

  /** Макушка ёлки (там звезда). */
  get starPoint(): Pt { return { x: this.top.x, y: this.top.y - STAR_H * 0.45 }; }
}
