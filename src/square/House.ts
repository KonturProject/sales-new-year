import * as Phaser from 'phaser';
import { itemByCode, type HousePlace } from '@/engine/catalog';
import type { HouseState } from '@/engine/house';
import type { GroupCode } from '@/engine/types';
import { DEPTH, GROUP_STYLE, HOUSE_ANCHORS, K, P } from './layout';
import { hasFrame, segment, TEX, TEXEL } from './textures';

const hex = (c: string) => Phaser.Display.Color.HexStringToColor(c).color;
const FONT = { fontFamily: "'Nunito Variable', Nunito, 'Trebuchet MS', sans-serif", fontSize: '29px', fontStyle: '900', resolution: 1.5 } as const;
const ON_WALL: readonly HousePlace[] = ['door', 'window', 'eave', 'roof', 'porch'];

const css = (c: number) => `#${c.toString(16).padStart(6, '0')}`;

/** Подложка таблички под Canvas: полоска процента фоном и цветная метка группы — одной картинкой. */
function canvasPlate(scene: Phaser.Scene, group: GroupCode, w: number): string {
  const key = `plate-${group}`;
  if (scene.textures.exists(key)) return key;
  const t = scene.textures.createCanvas(key, w + 8, 64)!;
  const c = t.getContext();
  c.fillStyle = 'rgba(36,20,11,.35)'; c.beginPath(); c.roundRect(4, 5, w, 57, 13); c.fill();
  c.fillStyle = '#4a2c1c'; c.strokeStyle = '#e9c27a'; c.lineWidth = 3; c.beginPath(); c.roundRect(2, 2, w, 57, 13); c.fill(); c.stroke();
  c.fillStyle = GROUP_STYLE[group].color; c.beginPath(); c.roundRect(10, 12, 9, 26, 4); c.fill();
  c.fillStyle = '#23140a'; c.beginPath(); c.roundRect(20, 44, w - 36, 9, 4); c.fill();
  t.refresh();
  return key;
}

/** Полоска процента под Canvas: в цвете, обрезается по проценту. */
function canvasPill(scene: Phaser.Scene, color: number, w: number): string {
  const key = `pill-${color.toString(16)}-${Math.round(w)}`;
  if (scene.textures.exists(key)) return key;
  const t = scene.textures.createCanvas(key, Math.ceil(w), 9)!;
  const c = t.getContext();
  c.fillStyle = css(color); c.beginPath(); c.roundRect(0, 0, w, 9, 4); c.fill();
  t.refresh();
  return key;
}

/** Домик группы: табличка (название, монеты, полоска процента плана) и вещи чердака и подвала. */
export class House {
  readonly plate: Phaser.GameObjects.Container;
  private readonly coinsText: Phaser.GameObjects.Text;
  private readonly barFill: Phaser.GameObjects.NineSlice | Phaser.GameObjects.Image;
  private readonly canvasMode: boolean;
  private readonly barW: number;
  private coinsShown = 0;
  private percent = 0;
  private readonly things = new Map<HousePlace, { purchaseId: number; img: Phaser.GameObjects.Container }>();

  constructor(private readonly scene: Phaser.Scene, readonly group: GroupCode) {
    const st = GROUP_STYLE[group];
    const home = P(...st.home);
    const box = scene.add.container(home.x + (group === 'СР1' ? -40 : 0), home.y + 44).setDepth(DEPTH.plates);
    const label = scene.add.text(0, -6, `${group} · ${st.name}`, { ...FONT, color: '#fff3dc' }).setOrigin(0, 0.5);
    const w = label.width + 130;
    this.barW = w - 36;
    // Canvas (без WebGL): NineSlice и тонировка там не рисуются — подложка и полоски готовыми картинками в цвете
    this.canvasMode = scene.game.renderer.type === Phaser.CANVAS;
    const parts: Phaser.GameObjects.GameObject[] = [];
    if (this.canvasMode) {
      parts.push(scene.add.image(-w / 2 - 2, -30, canvasPlate(scene, group, w)).setOrigin(0, 0));
      this.barFill = scene.add.image(-this.barW / 2, 14, canvasPill(scene, 0xf3b64b, this.barW)).setOrigin(0, 0).setVisible(false);
    } else {
      parts.push(
        scene.add.nineslice(-w / 2 - 2, -30, 'plate', undefined, w + 6, 64, 18, 18, 20, 20).setOrigin(0, 0),
        scene.add.image(-w / 2 + 8, -18, 'strip').setOrigin(0, 0).setTint(hex(st.color)),
        scene.add.nineslice(-this.barW / 2, 14, 'pill', undefined, this.barW, 9, 5, 5, 0, 0).setOrigin(0, 0).setTint(0x23140a),
      );
      this.barFill = scene.add.nineslice(-this.barW / 2, 14, 'pill', undefined, 10, 9, 5, 5, 0, 0).setOrigin(0, 0).setVisible(false);
    }
    label.setX(-w / 2 + 26);
    const coin = scene.add.image(w / 2 - 70, -6, 'coin').setScale(0.66);
    this.coinsText = scene.add.text(w / 2 - 48, -6, '0', { ...FONT, color: '#ffe2a0' }).setOrigin(0, 0.5);
    box.add([...parts, label, coin, this.coinsText, this.barFill]);
    this.plate = box;
  }

  /** Монеты на табличке (не меньше нуля) и полоска процента плана (100 % — полная, сверх — золотая метка). */
  syncPlate(coins: number, percent: number, animate = false): void {
    const target = Math.max(0, coins);
    if (animate && target !== this.coinsShown) {
      const o = { v: this.coinsShown };
      this.scene.tweens.add({ targets: o, v: target, duration: 900, onUpdate: () => this.coinsText.setText(String(Math.round(o.v))) });
    } else this.coinsText.setText(String(target));
    this.coinsShown = target;
    this.percent = percent;
    const fill = Math.min(1, percent / 100);
    const color = percent >= 100 ? 0xffd35c : 0xf3b64b;
    const width = Math.max(10, this.barW * fill);
    this.barFill.setVisible(fill > 0);
    if (this.barFill instanceof Phaser.GameObjects.NineSlice) {
      this.barFill.setTint(color);
      if (fill > 0) this.barFill.setSize(width, 9);
    } else {
      this.barFill.setTexture(canvasPill(this.scene, color, this.barW)).setCrop(0, 0, width, 9);
    }
  }

  get coins(): number { return this.coinsShown; }

  /** Монеты на табличке ± (сцена покупки списывает цену), полоска не меняется. */
  addCoins(delta: number): void { this.syncPlate(this.coinsShown + delta, this.percent, true); }

  /** Вещи по фактам; `pending` — покупки, чья сцена ещё не сыграна. */
  syncThings(state: HouseState, pending: ReadonlySet<number>): void {
    for (const [place, v] of Object.entries(state) as [HousePlace, { purchaseId: number; item: number }][]) {
      if (pending.has(v.purchaseId)) continue;
      if (this.things.get(place)?.purchaseId === v.purchaseId) continue;
      this.put(place, v.purchaseId, v.item);
    }
    for (const [place, v] of this.things) {
      if (state[place]?.purchaseId === v.purchaseId) continue;
      v.img.destroy();
      this.things.delete(place);
    }
  }

  /**
   * Поставить вещь на её место (прежняя уходит); возвращает контейнер с нулём в точке места — сцена может его
   * анимировать. Вещи на стене — позади маскота, дворовые — по глубине земли и со сугробиком у основания.
   */
  put(place: HousePlace, purchaseId: number, item: number): Phaser.GameObjects.Container | null {
    const art = itemByCode(item)?.art;
    if (!art) return null;
    this.things.get(place)?.img.destroy();
    this.things.delete(place);
    const box = place === 'eave' ? this.eave(item) : this.thing(place, art);
    if (!box) return null;
    this.things.set(place, { purchaseId, img: box });
    return box;
  }

  private thing(place: Exclude<HousePlace, 'eave'>, art: string): Phaser.GameObjects.Container | null {
    if (!hasFrame(this.scene, TEX.things, art)) return null;
    const a = HOUSE_ANCHORS[this.group][place];
    const at = P(a.x, a.y);
    const wall = ON_WALL.includes(place);
    const box = this.scene.add.container(at.x, at.y).setDepth(wall ? at.y - 120 : at.y);
    const img = this.scene.add.image(0, 0, TEX.things, art).setOrigin(0.5, 0.95);
    img.setScale((a.h * K) / img.frame.height);
    if (!wall) box.add(this.scene.add.image(0, -4, 'mound').setScale(((img.displayWidth * 1.25) / 640) * TEXEL.mound, 0.26 * TEXEL.mound).setAlpha(0.95));
    box.add(img);
    return box;
  }

  /** Карниз: тёплая гирлянда (207), разноцветная (208) или сосульки (209) по ломаной края крыши. */
  private eave(item: number): Phaser.GameObjects.Container {
    const line = HOUSE_ANCHORS[this.group].eave.map(([x, y]) => P(x, y));
    const box = this.scene.add.container(0, 0).setDepth(Math.max(...line.map((p) => p.y)) - 100);
    const points: { x: number; y: number }[] = [];
    for (let i = 1; i < line.length; i++) {
      const p0 = line[i - 1]!;
      const p1 = line[i]!;
      const n = Math.max(1, Math.round(Math.hypot(p1.x - p0.x, p1.y - p0.y) / 30));
      for (let k = i === 1 ? 0 : 1; k <= n; k++) points.push({ x: p0.x + ((p1.x - p0.x) * k) / n, y: p0.y + ((p1.y - p0.y) * k) / n });
    }
    if (item === 209) {
      points.forEach((p, i) => {
        const len = 16 + ((i * 7) % 3) * 8;
        box.add(this.scene.add.image(p.x, p.y, 'icicle').setOrigin(0.5, 0).setScale(0.95, len / 34));
      });
      return box;
    }
    for (let i = 1; i < line.length; i++) box.add(segment(this.scene, { x: line[i - 1]!.x, y: line[i - 1]!.y + 4 }, { x: line[i]!.x, y: line[i]!.y + 4 }, 4, 0x2a1d12));
    const colors = item === 207 ? [0xffd35c, 0xffb347] : [0xffd35c, 0xff6a5a, 0x6ecbff, 0x8fe07a, 0xd79bff];
    points.forEach((p, i) => {
      const col = colors[i % colors.length]!;
      box.add(this.scene.add.image(p.x, p.y + 14, 'bulb').setTint(col).setScale(0.9));
      const h = this.scene.add.image(p.x, p.y + 14, 'halo').setTint(col).setScale(0.26 * TEXEL.halo).setAlpha(0.55).setBlendMode(Phaser.BlendModes.ADD);
      box.add(h);
    });
    return box;
  }

  /** Где стоит вещь места (для камеры сцены), в мире. */
  spot(place: HousePlace): { x: number; y: number } {
    if (place === 'eave') {
      const line = HOUSE_ANCHORS[this.group].eave;
      const mid = line[Math.floor(line.length / 2)]!;
      return P(mid[0], mid[1]);
    }
    const a = HOUSE_ANCHORS[this.group][place];
    return P(a.x, a.y);
  }

  hasThing(purchaseId: number): boolean { return [...this.things.values()].some((t) => t.purchaseId === purchaseId); }
  get thingCount(): number { return this.things.size; }

  /** Рамки вещей в мире (проверка «не выходит за сцену»). */
  thingBounds(): { place: HousePlace; x: number; y: number; w: number; h: number }[] {
    return [...this.things].map(([place, t]) => { const b = t.img.getBounds(); return { place, x: b.x, y: b.y, w: b.width, h: b.height }; });
  }
}
