import * as Phaser from 'phaser';
import type { FinaleMusic } from '../FinaleMusic';
import type { Snapshot } from '@/data/api';
import type { Facts } from '@/data/facts';
import type { GrinchState } from '@/engine/grinch';
import type { RoomPlace } from '@/engine/catalog';
import type { GroupCode } from '@/engine/types';
import type { HonorCard } from '@/hud/honor';
import { LEAD_POSE } from '../art';
import type { House } from '../House';
import { CELL } from '../art';
import { DEPTH, P, SHOP, type Pt } from '../layout';
import type { Mascot } from '../Mascot';
import type { Rig } from '../rig';
import type { Showcase } from '../Showcase';
import type { SkyFx } from '../SkyFx';
import type { Kids } from '../Kids';
import type { People } from '../People';
import type { CeremonyHud } from '@/hud/ceremony';
import { hasFrame, TEX, TEXEL } from '../textures';
import type { Tree } from '../Tree';
import type { Weather } from '../Weather';

/** Всё, чем сцены двигают площадь. `facts` и `snapshot` — последние известные (для имён и итоговых чисел). */
export interface SceneKit {
  scene: Phaser.Scene;
  rig: Rig;
  tree: Tree;
  weather: Weather;
  /** салют, сияние и конфетти финала (pixelfx) */
  sky: SkyFx;
  /** семеро людей финала */
  people: People;
  /** малыши групп: по одному на сотрудника, только в финале (спека 15.2) */
  kids: Kids;
  /** музыка церемонии финала (кнопка «Звук»; выключена — молчит) */
  music: FinaleMusic;
  /** надписи церемонии финала поверх площади */
  ceremony: CeremonyHud;
  /** что церемония уже показала: гирлянда последней недели загорается в шаге 4, звезду надевают в шаге 6 */
  stage: { lastGarland: boolean; star: boolean };
  lead: Lead;
  /** витрина Круэллы с игрушкой дня (волна 2а) */
  showcase: Showcase;
  mascots: Record<GroupCode, Mascot>;
  houses: Record<GroupCode, House>;
  latest(): { snapshot: Snapshot; facts: Facts };
  /** покупка начала показываться: экран запоминает её номер (после перезагрузки не повторит) */
  markSeen(purchaseId: number): void;
  /** что Гринч натворил на экране сейчас: сцены меняют это в момент действия, без сцен — по фактам */
  showGrinch(g: GrinchState): void;
  shownGrinch(): GrinchState;
  /** часы сервера, ISO +03:00 */
  now(): string;
  /** свиток облёта: слетает со свиточка игрушки (`at` — в мире), разворачивается на экране, возвращается */
  honor(card: HonorCard, at: Pt | null): Promise<void>;
  /** комната группы поверх площади (волна 2б); `pop` — новая вещь места «выпрыгивает» */
  room(group: GroupCode, o: { ms: number; pop?: RoomPlace }): Promise<void>;
  /** панель «Сегодня в лавке» на `ms` (часовой показ) */
  shop(ms: number): Promise<void>;
}

export const wait = (scene: Phaser.Scene, ms: number) => new Promise<void>((r) => scene.time.delayedCall(ms, () => r()));
export const tween = (scene: Phaser.Scene, cfg: Phaser.Types.Tweens.TweenBuilderConfig) =>
  new Promise<void>((r) => { scene.tweens.add({ ...cfg, onComplete: () => r(), onStop: () => r() }); });

/** Круэлла у прилавка: стоит, встречает покупателя, отдаёт коробку, радуется. */
export class Lead {
  private readonly sprite: Phaser.GameObjects.Sprite | null;
  private readonly shadow: Phaser.GameObjects.Image | null = null;

  constructor(private readonly scene: Phaser.Scene) {
    const p = P(...SHOP.lead);
    this.sprite = hasFrame(scene, TEX.lead, LEAD_POSE.stand)
      ? scene.add.sprite(p.x, p.y, TEX.lead, LEAD_POSE.stand).setOrigin(0.5, CELL.foot / CELL.h).setScale(0.7).setDepth(p.y)
      : null;
    if (this.sprite) this.shadow = scene.add.image(p.x, p.y - 3, 'shadow').setDepth(DEPTH.pool).setAlpha(0.3).setScale(0.95 * TEXEL.shadow, 0.6 * TEXEL.shadow);
  }

  /** Финал: Круэлла вышла из-за прилавка в центр (её ведёт `People`) — у прилавка её нет. */
  hide(on: boolean): void {
    this.sprite?.setVisible(!on);
    this.shadow?.setVisible(!on);
  }

  pose(name: keyof typeof LEAD_POSE): void { this.sprite?.setFrame(LEAD_POSE[name]); }

  async joy(): Promise<void> {
    if (!this.sprite) return;
    this.pose('joy');
    await tween(this.scene, { targets: this.sprite, y: this.sprite.y - 26, duration: 200, yoyo: true, ease: 'Quad.out' });
    this.pose('stand');
  }
}

/** Надпись над сценой на `ms` миллисекунд («Подозрительная тишина…», «Платёжка СР6 спасла праздник!»). */
export function say(scene: Phaser.Scene, x: number, y: number, text: string, ms = 3000): void {
  const t = scene.add.text(x, y, text, {
    fontFamily: "'Nunito Variable', Nunito, 'Trebuchet MS', sans-serif", fontSize: '34px', fontStyle: '900', color: '#fff3dc',
    backgroundColor: '#4a2c1cee', padding: { x: 18, y: 8 }, resolution: 1.5,
  }).setOrigin(0.5, 1).setDepth(DEPTH.top).setAlpha(0);
  scene.tweens.add({ targets: t, alpha: 1, y: y - 14, duration: 320, ease: 'Back.out' });
  scene.tweens.add({ targets: t, alpha: 0, delay: ms, duration: 400, onComplete: () => t.destroy() });
}

/** Пузырь реплики над головой персонажа (низ пузыря — `y`): светлый, с хвостиком вниз, сам исчезает через `ms`. */
export function bubble(scene: Phaser.Scene, x: number, y: number, text: string, ms = 2000): void {
  const t = scene.add.text(x, y - 12, text, {
    fontFamily: "'Nunito Variable', Nunito, 'Trebuchet MS', sans-serif", fontSize: '30px', fontStyle: '900', color: '#4a2c1c',
    backgroundColor: '#fff6e2', padding: { x: 16, y: 8 }, resolution: 1.5,
  }).setOrigin(0.5, 1).setDepth(DEPTH.top).setAlpha(0).setScale(0.6);
  const tail = scene.add.triangle(x, y - 6, 0, 0, 22, 0, 6, 16, 0xfff6e2).setOrigin(0.5, 0).setDepth(DEPTH.top).setAlpha(0);
  scene.tweens.add({ targets: t, alpha: 1, scale: 1, duration: 260, ease: 'Back.out' });
  scene.tweens.add({ targets: tail, alpha: 1, duration: 260 });
  scene.tweens.add({ targets: [t, tail], alpha: 0, delay: ms, duration: 300, onComplete: () => { t.destroy(); tail.destroy(); } });
}

/** Плашка над игрушкой: «Фамилия И.» на 3 секунды. */
export function namePlate(scene: Phaser.Scene, x: number, y: number, text: string): void {
  const t = scene.add.text(x, y - 34, text, {
    fontFamily: "'Nunito Variable', Nunito, 'Trebuchet MS', sans-serif", fontSize: '26px', fontStyle: '900', color: '#fff3dc', backgroundColor: '#4a2c1cdd',
    padding: { x: 12, y: 5 }, resolution: 1.5,
  }).setOrigin(0.5, 1).setDepth(DEPTH.top).setAlpha(0);
  scene.tweens.add({ targets: t, alpha: 1, y: y - 46, duration: 300, ease: 'Back.out' });
  scene.tweens.add({ targets: t, alpha: 0, delay: 3000, duration: 400, onComplete: () => t.destroy() });
}
