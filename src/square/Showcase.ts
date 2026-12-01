import * as Phaser from 'phaser';
import { itemByCode } from '@/engine/catalog';
import type { ToyOfDayState } from '@/engine/toyOfDay';
import { P, TOY_SIZE } from './layout';
import { hasFrame, TEX } from './textures';

/**
 * Подставка игрушки дня — на снегу у Круэллы, перед окном лавки (правка владельца 01.12; раньше игрушка парила над лавкой).
 * Владелец предлагал справа от Круэллы, но там её шуба почти касается веток ёлки: подставка уходила за ветки.
 */
const STAND_AT: readonly [number, number] = [628, 276];
/** высота подставки в мире (вместе со снежным холмиком) */
const STAND_H = 132;
/** точки кадра подставки (доли ширины и высоты): низ холмика, центр подушки, центр таблички */
const FOOT = 0.93;
const CUSHION = { x: 0.507, y: 0.216 };
const PLAQUE = { x: 0.44, y: 0.62 };
/** игрушка на подушке крупнее, чем на ёлке: иначе сливается с окном лавки */
const TOY_K = 1.45;

/**
 * Витрина Круэллы (волна 2а): игрушка дня лежит на бархатной подушке резной подставки, пока она в продаже. Купили,
 * ушла в 18:00, выходной — подушка пустеет, подставка остаётся. В сцене покупки Круэлла сама снимает игрушку (`take`).
 */
export class Showcase {
  private readonly stand: Phaser.GameObjects.Image | null;
  private readonly toy: Phaser.GameObjects.Image | null;
  private shown = false;
  private code = 0;
  /**
   * Игрушка, которую Круэлла сняла с подставки в сцене покупки. Пока сцена идёт, покупка в фактах ещё «впереди» и витрина
   * по фактам снова «в продаже» — эту игрушку не возвращаем, пока не сменятся статус или игрушка.
   */
  private taken = 0;

  constructor(private readonly scene: Phaser.Scene) {
    const foot = P(...STAND_AT);
    this.stand = hasFrame(scene, TEX.things, 'stand')
      ? scene.add.image(foot.x, foot.y, TEX.things, 'stand').setOrigin(0.5, FOOT).setDepth(foot.y)
      : null;
    this.stand?.setScale(STAND_H / this.stand.frame.height);
    const w = this.stand?.displayWidth ?? 0;
    const h = this.stand?.displayHeight ?? 0;
    const at = (fx: number, fy: number) => ({ x: foot.x + (fx - 0.5) * w, y: foot.y - (FOOT - fy) * h });
    const cushion = at(CUSHION.x, CUSHION.y);
    this.toy = hasFrame(scene, TEX.toys, 'toy-501')
      ? scene.add.image(cushion.x, cushion.y + 6, TEX.toys, 'toy-501').setOrigin(0.5, 0.88).setDepth(foot.y + 0.5).setAlpha(0)
      : null;
    this.toy?.setScale((TOY_SIZE * TOY_K) / this.toy.frame.height);
    if (this.stand) {
      const plaque = at(PLAQUE.x, PLAQUE.y);
      scene.add.text(plaque.x, plaque.y, 'Игрушка\nдня', {
        fontFamily: "'Nunito Variable', Nunito, 'Trebuchet MS', sans-serif", fontSize: '9.5px', fontStyle: '900', color: '#4a2314',
        align: 'center', lineSpacing: -3, resolution: 3,
      }).setOrigin(0.5, 0.5).setDepth(foot.y + 0.4);
    }
  }

  /** Лежит ли игрушка на подставке (для проверок и сцен). */
  get visible(): boolean { return this.shown; }
  /** Код игрушки на подставке. */
  get item(): number { return this.code; }

  sync(state: ToyOfDayState): void {
    if (state.status !== 'open' || state.item !== this.taken) this.taken = 0;
    const open = state.status === 'open' && this.taken === 0;
    if (open && state.item !== this.code) {
      const art = itemByCode(state.item)?.art;
      if (this.toy && art && hasFrame(this.scene, TEX.toys, art)) this.toy.setFrame(art).setScale((TOY_SIZE * TOY_K) / this.toy.frame.height);
      this.code = state.item;
    }
    if (open === this.shown) return;
    this.shown = open;
    this.fade(open);
  }

  /** Круэлла сняла игрушку с подставки и отдаёт её покупателю. */
  take(): void {
    if (!this.shown) return;
    this.taken = this.code;
    this.shown = false;
    this.fade(false);
  }

  private fade(on: boolean): void {
    if (!this.toy) return;
    this.scene.tweens.killTweensOf(this.toy);
    this.scene.tweens.add({ targets: this.toy, alpha: on ? 1 : 0, duration: on ? 500 : 350 });
  }
}
