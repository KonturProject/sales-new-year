import * as Phaser from 'phaser';
import { itemByCode, type HousePlace } from '@/engine/catalog';
import type { HouseState } from '@/engine/house';
import type { GroupCode } from '@/engine/types';
import { DEPTH, GROUP_STYLE, HOUSE_ANCHORS, P } from './layout';
import { hasFrame, TEX } from './textures';

const hex = (c: string) => Phaser.Display.Color.HexStringToColor(c).color;
const FONT = { fontFamily: "'Nunito Variable', Nunito, 'Trebuchet MS', sans-serif", fontSize: '29px', fontStyle: '900', resolution: 2 } as const;
/** Высота вещи домика в мире на единицу масштаба места. */
const THING_H = 260;
const ON_WALL: readonly HousePlace[] = ['door', 'window', 'eave', 'roof', 'porch'];

/** Домик группы: табличка (название, монеты, полоска процента плана) и вещи чердака и подвала. */
export class House {
  readonly plate: Phaser.GameObjects.Container;
  private readonly coinsText: Phaser.GameObjects.Text;
  private readonly bar: Phaser.GameObjects.Graphics;
  private readonly barW: number;
  private coinsShown = 0;
  private percent = 0;
  private readonly things = new Map<HousePlace, { purchaseId: number; img: Phaser.GameObjects.Image }>();

  constructor(private readonly scene: Phaser.Scene, readonly group: GroupCode) {
    const st = GROUP_STYLE[group];
    const home = P(...st.home);
    const box = scene.add.container(home.x + (group === 'СР1' ? -40 : 0), home.y + 44).setDepth(DEPTH.plates);
    const label = scene.add.text(0, -6, `${group} · ${st.name}`, { ...FONT, color: '#fff3dc' }).setOrigin(0, 0.5);
    const w = label.width + 130;
    const g = scene.add.graphics();
    g.fillStyle(0x24140b, 0.35).fillRoundedRect(-w / 2 + 3, -25, w, 58, 13);
    g.fillStyle(0x4a2c1c, 1).fillRoundedRect(-w / 2, -28, w, 58, 13).lineStyle(3, 0xe9c27a, 1).strokeRoundedRect(-w / 2, -28, w, 58, 13);
    g.fillStyle(hex(st.color), 1).fillRoundedRect(-w / 2 + 8, -18, 9, 26, 4);
    label.setX(-w / 2 + 26);
    const coin = scene.add.image(w / 2 - 70, -6, 'coin').setScale(0.66);
    this.coinsText = scene.add.text(w / 2 - 48, -6, '0', { ...FONT, color: '#ffe2a0' }).setOrigin(0, 0.5);
    this.barW = w - 36;
    this.bar = scene.add.graphics();
    box.add([g, label, coin, this.coinsText, this.bar]);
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
    const x = -this.barW / 2;
    const fill = Math.min(1, percent / 100);
    this.bar.clear();
    this.bar.fillStyle(0x23140a, 1).fillRoundedRect(x, 14, this.barW, 9, 4);
    if (fill > 0) this.bar.fillStyle(percent >= 100 ? 0xffd35c : 0xf3b64b, 1).fillRoundedRect(x, 14, Math.max(9, this.barW * fill), 9, 4);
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

  /** Поставить вещь на её место; возвращает картинку (сцена может её анимировать). */
  put(place: HousePlace, purchaseId: number, item: number): Phaser.GameObjects.Image | null {
    const art = itemByCode(item)?.art;
    if (!art || !hasFrame(this.scene, TEX.things, art)) return null;
    const a = HOUSE_ANCHORS[this.group][place];
    this.things.get(place)?.img.destroy();
    const img = this.scene.add.image(a.x, a.y, TEX.things, art).setOrigin(0.5, 0.95).setDepth(ON_WALL.includes(place) ? a.y - 60 : a.y);
    img.setScale((THING_H * a.scale) / img.frame.height);
    this.things.set(place, { purchaseId, img });
    return img;
  }

  hasThing(purchaseId: number): boolean { return [...this.things.values()].some((t) => t.purchaseId === purchaseId); }
  get thingCount(): number { return this.things.size; }
}
