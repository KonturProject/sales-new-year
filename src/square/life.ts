import * as Phaser from 'phaser';
import { GROUPS } from '@/engine/types';
import { POSE } from './art';
import { DEPTH, MASCOT_SCALE, P } from './layout';
import type { Mascot } from './Mascot';
import { tween, wait, type SceneKit } from './scenes/kit';

/** Пауза между движениями эстафеты: каждое длится 0,7–2 с, так что окна без движения дольше 3 с нет (спека 6.3). */
const EVERY_MS = 1800;

/** Жизнь в покое: по одному, эстафетой — дышит, прыгает, машет, оглядывается, идёт к соседу, лепит снежок. */
export class Life {
  private last: Mascot | null = null;

  constructor(private readonly kit: SceneKit, private readonly calm: () => boolean) {
    kit.scene.time.addEvent({ delay: EVERY_MS, loop: true, callback: () => void this.tick() });
  }

  private async tick(): Promise<void> {
    if (!this.calm()) return;
    const free = GROUPS.map((g) => this.kit.mascots[g]).filter((m) => m.atHome && m.ready && m !== this.last);
    const m = Phaser.Utils.Array.GetRandom(free) as Mascot | undefined;
    if (!m) return;
    this.last = m;
    const t = m.own();
    const { scene, weather } = this.kit;
    const act = Phaser.Math.Between(0, 5);
    if (act === 0) {
      // вдох-выдох
      await tween(scene, { targets: m.sprite, scaleY: MASCOT_SCALE * 1.03, scaleX: MASCOT_SCALE * 0.99, duration: 1300, yoyo: true, ease: 'Sine.inOut' });
    } else if (act === 1) {
      await m.hop(34, t);
    } else if (act === 2) {
      // радуется и покачивается
      m.pose(POSE.joy);
      await tween(scene, { targets: m.sprite, angle: 3, duration: 650, yoyo: true, repeat: 1, ease: 'Sine.inOut' });
    } else if (act === 3) {
      // оглядывается
      await m.turn(-1, t);
      await wait(scene, 900);
      await m.turn(1, t);
      await wait(scene, 300);
    } else if (act === 4) {
      // к соседу: пара шагов к площади и обратно
      const toward = P(836, 520);
      const dx = Math.sign(toward.x - m.x) * 110;
      await m.go([{ x: m.x + dx, y: m.y + 14 }], 200, t);
      await wait(scene, 500);
      await m.go([m.home], 200, t);
      await m.turn(1, t);
    } else {
      // лепит снежок и подбрасывает
      m.pose(POSE.reach);
      weather.puff(m.x + 30, m.y - 6, 6, 40, 20);
      await wait(scene, 450);
      const ball = scene.add.image(m.x + 30, m.y - 110, 'flake').setDepth(DEPTH.fx).setScale(0.9);
      await tween(scene, { targets: ball, y: ball.y - 120, duration: 520, yoyo: true, ease: 'Sine.out' });
      weather.puff(ball.x, ball.y, 6, 40, 20);
      ball.destroy();
    }
    if (m.owns(t)) { m.idle(); m.sprite.setAngle(0); m.sync(); }
  }
}
