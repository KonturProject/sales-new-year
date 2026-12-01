import { slotsOfTier, TIERS } from '@/engine/catalog';
import type { GroupCode } from '@/engine/types';
import { say, wait, type SceneKit } from './kit';

/** Остановка облёта: именная игрушка, кому она и записка РГ (пустая — без записки). */
export interface TourStop {
  purchaseId: number;
  slot: number;
  /** «Фамилия И.» */
  name: string;
  group: GroupCode;
  /** название игрушки */
  toy: string;
  note: string;
}

/** ярус — 3 с, пять ярусов ≈ 15 с */
const TIER_MS = 3000;

/**
 * Облёт ёлки (волна 2а): камера проходит ярусы снизу вверх, затем подлетает к именным игрушкам — свиточек каждой слетает
 * с ёлки и разворачивается на весь экран: «В честь Фамилия И.», записка РГ, группа и игрушка (правка владельца 01.12), —
 * и уходит на общий план. Любая сцена в очереди (покупка, платёжка…)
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
      rig.look(p.x, p.y + 20, 2, 2.2);
      await wait(scene, 1100);
      const at = tree.scrollPoint(s.purchaseId);
      tree.spotlight(s.purchaseId);
      await kit.honor({ name: s.name, group: s.group, toy: s.toy, note: s.note }, at);
      tree.spotlight(null);
      if (interrupted()) return;
    }
  } finally {
    tree.spotlight(null);
    rig.wide(1.5);
  }
  await wait(scene, 1600);
}
