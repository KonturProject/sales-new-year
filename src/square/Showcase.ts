import * as Phaser from 'phaser';
import { itemByCode } from '@/engine/catalog';
import type { ToyOfDayState } from '@/engine/toyOfDay';
import { DEPTH, P, SHOP, TOY_SIZE } from './layout';
import { hasFrame, TEX } from './textures';

/**
 * Витрина Круэллы (волна 2а): игрушка дня парит над прилавком с табличкой «Игрушка дня», пока она в продаже.
 * Купили, ушла в 18:00, выходной — витрина пустеет. В сцене покупки Круэлла сама снимает игрушку с витрины (`take`).
 */
export class Showcase {
  private readonly toy: Phaser.GameObjects.Image | null;
  private readonly sign: Phaser.GameObjects.Text;
  private shown = false;
  private code = 0;
  /**
   * Игрушка, которую Круэлла сняла с витрины в сцене покупки. Пока сцена идёт, покупка в фактах ещё «впереди» и витрина
   * по фактам снова «в продаже» — эту игрушку не возвращаем, пока не сменятся статус или игрушка.
   */
  private taken = 0;

  constructor(private readonly scene: Phaser.Scene) {
    const c = P(...SHOP.counter);
    const at = { x: c.x - 70, y: c.y - 150 };
    this.toy = hasFrame(scene, TEX.toys, 'toy-501')
      ? scene.add.image(at.x, at.y, TEX.toys, 'toy-501').setOrigin(0.5, 0.5).setDepth(DEPTH.fx - 1).setAlpha(0)
      : null;
    this.toy?.setScale((TOY_SIZE * 1.6) / this.toy.frame.height);
    this.sign = scene.add.text(at.x, at.y + TOY_SIZE * 0.9, 'Игрушка дня', {
      fontFamily: "'Nunito Variable', Nunito, 'Trebuchet MS', sans-serif", fontSize: '22px', fontStyle: '900', color: '#fff3dc',
      backgroundColor: '#8a1f3add', padding: { x: 10, y: 3 }, resolution: 1,
    }).setOrigin(0.5, 0).setDepth(DEPTH.fx - 1).setAlpha(0);
    if (this.toy) scene.tweens.add({ targets: this.toy, y: at.y - 10, duration: 1600, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
  }

  /** Видна ли игрушка на витрине (для проверок и сцен). */
  get visible(): boolean { return this.shown; }
  /** Код игрушки на витрине. */
  get item(): number { return this.code; }

  sync(state: ToyOfDayState): void {
    if (state.status !== 'open' || state.item !== this.taken) this.taken = 0;
    const open = state.status === 'open' && this.taken === 0;
    if (open && state.item !== this.code) {
      const art = itemByCode(state.item)?.art;
      if (this.toy && art && hasFrame(this.scene, TEX.toys, art)) this.toy.setFrame(art).setScale((TOY_SIZE * 1.6) / this.toy.frame.height);
      this.code = state.item;
    }
    if (open === this.shown) return;
    this.shown = open;
    this.fade(open);
  }

  /** Круэлла сняла игрушку с витрины и отдаёт её покупателю. */
  take(): void {
    if (!this.shown) return;
    this.taken = this.code;
    this.shown = false;
    this.fade(false);
  }

  private fade(on: boolean): void {
    for (const o of [this.toy, this.sign]) {
      if (!o) continue;
      this.scene.tweens.add({ targets: o, alpha: on ? 1 : 0, duration: on ? 500 : 350 });
    }
  }
}
