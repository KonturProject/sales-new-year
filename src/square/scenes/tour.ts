import * as Phaser from 'phaser';
import { slotsOfTier, TIERS } from '@/engine/catalog';
import { DEPTH, TOY_SIZE } from '../layout';
import { say, tween, wait, type SceneKit } from './kit';

/** Остановка облёта: именная игрушка, кому она и записка РГ (пустая — без записки). */
export interface TourStop {
  purchaseId: number;
  slot: number;
  /** «Фамилия И.» */
  name: string;
  note: string;
}

const FONT = "'Nunito Variable', Nunito, 'Trebuchet MS', sans-serif";
/** ярус — 3 с, пять ярусов ≈ 15 с */
const TIER_MS = 3000;
/** свиток у игрушки открыт 4 с */
const STOP_MS = 4000;

/**
 * Облёт ёлки (волна 2а): камера проходит ярусы снизу вверх, затем останавливается у именных игрушек — у каждой
 * разворачивается свиток «Фамилия И.» с запиской РГ, — и уходит на общий план. Любая сцена в очереди (покупка, платёжка…)
 * прерывает облёт на границе шага: `interrupted` проверяется после яруса и после игрушки.
 */
export async function tourScene(kit: SceneKit, stops: readonly TourStop[], interrupted: () => boolean): Promise<void> {
  const { scene, rig, tree } = kit;
  try {
    for (const t of TIERS) {
      const row = slotsOfTier(t).map((n) => tree.slot(n));
      const x = row.reduce((s, p) => s + p.x, 0) / row.length;
      const y = row.reduce((s, p) => s + p.y, 0) / row.length;
      rig.look(x, y, 1.7, 1.3);
      if (t === TIERS[0]) say(scene, x, y - 140, 'Облёт ёлки', 2400);
      await wait(scene, TIER_MS);
      if (interrupted()) return;
    }
    for (const s of stops) {
      if (!tree.isShown(s.purchaseId)) continue; // Гринч унёс или отменили, пока летели
      const p = tree.slot(s.slot);
      rig.look(p.x, p.y - 40, 2, 2.2);
      await wait(scene, 900);
      tree.spotlight(s.purchaseId);
      await scrollAt(scene, p.x, p.y - 26, s.name, s.note);
      tree.spotlight(null);
      if (interrupted()) return;
    }
  } finally {
    tree.spotlight(null);
    rig.wide(1.5);
  }
  await wait(scene, 1600);
}

/** Свиток над игрушкой (низ свитка — `y`): разворачивается сверху вниз, держится `STOP_MS`, сворачивается. */
async function scrollAt(scene: Phaser.Scene, x: number, y: number, name: string, note: string): Promise<void> {
  const nameText = scene.add.text(0, 0, name, { fontFamily: FONT, fontSize: '30px', fontStyle: '900', color: '#4a2c1c', resolution: 1.5 }).setOrigin(0.5, 0);
  const noteText = note
    ? scene.add.text(0, 0, `«${note}»`, {
      fontFamily: FONT, fontSize: '23px', fontStyle: '700', color: '#6b3f22', align: 'center', resolution: 1.5,
      wordWrap: { width: 340, useAdvancedWrap: true },
    }).setOrigin(0.5, 0)
    : null;
  const w = Math.max(nameText.width, noteText?.width ?? 0, 200) + 48;
  const h = nameText.height + (noteText ? noteText.height + 8 : 0) + 34;
  const paper = scene.add.graphics();
  paper.fillStyle(0xfff6e2, 1).fillRoundedRect(-w / 2, 0, w, h, 10).lineStyle(3, 0xb07a3f, 1).strokeRoundedRect(-w / 2, 0, w, h, 10);
  const rod = (ry: number) => scene.add.graphics().fillStyle(0x7a4a24, 1).fillRoundedRect(-w / 2 - 12, ry - 7, w + 24, 14, 7);
  nameText.setY(17);
  noteText?.setY(17 + nameText.height + 8);
  const top = Math.max(16, y - h - TOY_SIZE * 0.4);
  const card = scene.add.container(x, top, [paper, nameText, ...(noteText ? [noteText] : []), rod(0), rod(h)]).setDepth(DEPTH.top).setScale(1, 0.04).setAlpha(0);
  await tween(scene, { targets: card, scaleY: 1, alpha: 1, duration: 520, ease: 'Back.out' });
  await wait(scene, STOP_MS);
  await tween(scene, { targets: card, scaleY: 0.04, alpha: 0, duration: 320, ease: 'Quad.in' });
  card.destroy();
}
