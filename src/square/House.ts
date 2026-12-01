import * as Phaser from 'phaser';
import type { GroupCode } from '@/engine/types';
import { DEPTH, GROUP_STYLE, P } from './layout';

const hex = (c: string) => Phaser.Display.Color.HexStringToColor(c).color;
const FONT = { fontFamily: "'Nunito Variable', Nunito, 'Trebuchet MS', sans-serif", fontSize: '29px', fontStyle: '900', resolution: 1.5 } as const;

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

/** Домик группы: табличка (название, монеты, полоска процента плана). Вещи с волны 2б — в комнате, снаружи их нет. */
export class House {
  readonly plate: Phaser.GameObjects.Container;
  private readonly coinsText: Phaser.GameObjects.Text;
  private readonly barFill: Phaser.GameObjects.NineSlice | Phaser.GameObjects.Image;
  private readonly canvasMode: boolean;
  private readonly barW: number;
  private coinsShown = 0;
  private percent = 0;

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
}
