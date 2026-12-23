import { GROUPS } from '@/engine/types';
import { POSE } from '../art';
import { readMs, type DirectorSaid } from '../finale/director';
import type { finalSpots } from '../finale/picture';
import { K, TREE } from '../layout';
import { tween, wait, type SceneKit } from './kit';

/**
 * Генеральный директор перед салютом (спека 16): выглядывает снизу экрана, площадь оборачивается к нему, вырастает по
 * пояс, говорит в облачке, вскидывает руки — и вниз; дальше салют. Картинка не пришла — фраза плашкой. Отменили финал
 * посреди поздравления — слой уже убран (`ceremony.clear`), обратно не показываем.
 */
export async function greet(kit: SceneKit, said: DirectorSaid, spots: ReturnType<typeof finalSpots>): Promise<void> {
  const { scene, ceremony, mascots, kids } = kit;
  const g = ceremony.greeting;
  const live = () => kit.latest().snapshot.finale !== null;
  if (!live()) return;
  if (!g.ready) {
    ceremony.plate(said.text);
    await wait(scene, readMs(said.text));
    ceremony.plate(null);
    return;
  }

  const at = { k: 0, sway: 0 };
  const draw = () => { if (live()) g.place(at.k, at.sway); };
  const grow = (k: number, duration: number, ease: string) => tween(scene, { targets: at, k, duration, ease, onUpdate: draw });
  /** Площадь радуется волной; потом маскоты снова лицом к середине. */
  const joy = (height: number, hops: number) => {
    GROUPS.forEach((group, i) => void (async () => {
      const m = mascots[group];
      const spot = spots.mascots[group];
      // ещё бежит на место — не отвлекаем
      if (Math.hypot(m.x - spot.x, m.y - spot.y) > 8) return;
      const t = m.own();
      await wait(scene, i * 90);
      if (!m.owns(t)) return;
      // он слева внизу — туда и смотрят
      m.face(-1);
      m.pose(POSE.joy);
      await m.hop(height, t, hops);
      if (!m.owns(t)) return;
      m.pose(POSE.stand);
      m.face(spot.x < TREE.cx * K ? 1 : -1);
    })());
    kids.cheer(GROUPS, hops * 900);
  };

  g.place(0, 0);
  g.step('peek');
  // макушка, глаза и ладонь
  await grow(0.4, 520, 'Back.out');
  if (!live()) return;
  joy(34, 2);
  await wait(scene, 750);

  if (!live()) return;
  g.step('rise');
  await grow(1, 760, 'Back.out');
  if (!live()) return;

  g.step('say');
  g.say(said.text);
  // покачивается, пока говорит
  const half = readMs(said.text) / 8;
  await tween(scene, { targets: at, sway: { from: 0, to: 1.1 }, duration: half, ease: 'Sine.inOut', yoyo: true, repeat: 3, onUpdate: draw });
  if (!live()) return;

  g.step('cheer');
  joy(60, 2);
  await tween(scene, { targets: at, k: 1.035, sway: 0, duration: 210, ease: 'Quad.out', yoyo: true, repeat: 1, onUpdate: draw });
  await wait(scene, 450);
  if (!live()) return;

  g.step('leave');
  g.say(null);
  // подскок перед уходом небольшой: выше виден ровный низ картинки
  await tween(scene, { targets: at, k: 0, duration: 480, ease: 'Back.in', easeParams: [0.8], onUpdate: draw });
  g.step(null);
}
