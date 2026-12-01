import * as Phaser from 'phaser';
import type { Sky } from './daytime';
import { DEPTH, H, LAMPS, P, SMOKE, W, WINDOWS } from './layout';
import { TEXEL } from './textures';

const rnd = (a: number, b: number) => a + Math.random() * (b - a);
type Flake = Phaser.GameObjects.Image & { v: number; w: number; p: number; sw: number };

/** Снег (всегда, лёгкий), дым из труб, свет окон и фонарей с мерцанием, цвет суток умножением на всю сцену. */
/** На сколько снег выходит за площадь с каждой стороны: на полях широкого окна тоже идёт снег. */
const SNOW_SIDE = W * 0.2;

export class Weather {
  private readonly flakes: Flake[] = [];
  private readonly halos: Phaser.GameObjects.Image[] = [];
  private readonly tint: Phaser.GameObjects.Rectangle;
  private haloK = 1;
  private sky: Sky | null = null;

  /** лёгкий режим: без подсветки окон, мерцания огней и следов, реже дым, меньше снега и искр */
  constructor(private readonly scene: Phaser.Scene, readonly low: boolean) {
    for (const [x, y] of LAMPS) { const p = P(x, y); this.halos.push(scene.add.image(p.x, p.y, 'halo').setScale(1.35 * TEXEL.halo).setData('k', 0.5)); }
    // подсветка окон — большие пятна с наложением ADD, самое тяжёлое для слабой видеокарты; окна на картинке и так горят
    if (!low) for (const [x, y] of WINDOWS) { const p = P(x, y); this.halos.push(scene.add.image(p.x, p.y, 'halo').setScale(0.72 * TEXEL.halo).setData('k', 0.34)); }
    for (const h of this.halos) h.setBlendMode(Phaser.BlendModes.ADD).setDepth(DEPTH.halo);
    this.tint = scene.add.rectangle(W / 2, H / 2, W, H, 0xffffff, 1).setDepth(DEPTH.tint).setBlendMode(Phaser.BlendModes.MULTIPLY);
    // снег шире площади: на широком окне по бокам поля, и они тоже в снегу (снежинок столько же — чуть реже, кадр не дороже)
    for (let i = 0; i < (low ? 160 : 480); i++) {
      const near = i % 9 === 0;
      const f = scene.add.image(rnd(-SNOW_SIDE, W + SNOW_SIDE), rnd(-40, H), 'flake').setDepth(DEPTH.snow)
        .setScale(near ? rnd(0.48, 0.8) : rnd(0.18, 0.42)).setAlpha(near ? 0.75 : rnd(0.55, 0.95)) as Flake;
      f.v = near ? rnd(105, 150) : rnd(42, 92);
      f.w = rnd(0.5, 1.3);
      f.p = rnd(0, 6.28);
      f.sw = rnd(12, 38);
      this.flakes.push(f);
    }
    scene.time.addEvent({ delay: low ? 2000 : 620, loop: true, callback: () => this.smoke() });
    // мерцание огней; в лёгком режиме огни светят ровно
    if (!low) scene.time.addEvent({ delay: 700, loop: true, callback: () => {
      const h = Phaser.Utils.Array.GetRandom(this.halos) as Phaser.GameObjects.Image;
      scene.tweens.add({ targets: h, alpha: (h.getData('k') as number) * this.haloK * rnd(0.75, 1.15), duration: 600 });
    } });
  }

  /** Облик суток; первый раз — сразу, дальше — плавно за 3 с. */
  setSky(sky: Sky): void {
    if (this.sky && this.sky.color === sky.color && this.sky.halo === sky.halo) return;
    const first = !this.sky;
    const from = Phaser.Display.Color.IntegerToColor(this.tint.fillColor);
    const to = Phaser.Display.Color.IntegerToColor(sky.color);
    this.sky = sky;
    this.haloK = sky.halo;
    const o = { t: first ? 1 : 0 };
    const apply = () => {
      const c = Phaser.Display.Color.Interpolate.ColorWithColor(from, to, 100, o.t * 100);
      this.tint.setFillStyle(Phaser.Display.Color.GetColor(c.r, c.g, c.b), 1);
    };
    if (first) apply();
    else this.scene.tweens.add({ targets: o, t: 1, duration: 3000, onUpdate: apply });
    for (const h of this.halos) this.scene.tweens.add({ targets: h, alpha: (h.getData('k') as number) * sky.halo, duration: first ? 1 : 3000 });
  }

  private smoke(): void {
    const [x, y] = Phaser.Utils.Array.GetRandom([...SMOKE]) as readonly [number, number];
    const p = P(x, y);
    const s = this.scene.add.image(p.x + rnd(-5, 5), p.y - 30, 'smoke').setDepth(p.y + 20).setScale(0.32).setAlpha(0);
    this.scene.tweens.add({ targets: s, alpha: { from: 0.6, to: 0 }, scale: 1.2, y: p.y - 200, x: p.x + rnd(18, 62), duration: 4200, ease: 'Sine.out', onComplete: () => s.destroy() });
  }

  /** Сцена открытия: свет окон и фонарей гаснет и загорается по одному. */
  async lightUp(): Promise<void> {
    for (const h of this.halos) { this.scene.tweens.killTweensOf(h); h.setAlpha(0); }
    const order = [...this.halos].sort((a, b) => a.x - b.x);
    order.forEach((h, i) => this.scene.tweens.add({ targets: h, alpha: (h.getData('k') as number) * this.haloK, delay: 300 + i * 110, duration: 400 }));
    await new Promise<void>((r) => this.scene.time.delayedCall(500 + order.length * 110, () => r()));
  }

  footprint(x: number, y: number, dx: number, dy: number): void {
    if (this.low) return;
    const f = this.scene.add.image(x, y, 'print').setDepth(DEPTH.prints).setAlpha(0.42).setScale(1.16).setRotation(Math.atan2(dy * 0.5, dx));
    this.scene.tweens.add({ targets: f, alpha: 0, delay: 9000, duration: 5000, onComplete: () => f.destroy() });
  }

  /** Россыпь снежинок или искр. */
  puff(x: number, y: number, n = 10, spread = 70, up = 46, key = 'flake', scale: [number, number] = [0.4, 0.9]): void {
    const count = this.low ? Math.ceil(n / 2) : n;
    for (let i = 0; i < count; i++) {
      const s = this.scene.add.image(x, y, key).setDepth(DEPTH.fx).setScale(rnd(...scale)).setRotation(rnd(0, 6));
      const a = rnd(-Math.PI, 0);
      this.scene.tweens.add({
        targets: s, x: x + Math.cos(a) * spread * rnd(0.4, 1), y: { value: y + Math.sin(a) * up * rnd(0.4, 1.2) + 30, ease: 'Sine.in' },
        alpha: 0, scale: 0.05, duration: rnd(500, 950), onComplete: () => s.destroy(),
      });
    }
  }

  update(dtMs: number): void {
    const s = Math.min(dtMs, 50) / 1000;
    const t = this.scene.time.now / 1000;
    for (const f of this.flakes) {
      f.y += f.v * s;
      f.x += Math.sin(t * f.w + f.p) * f.sw * s - 12 * s;
      if (f.y > H + 20) { f.y = -20; f.x = rnd(-SNOW_SIDE, W + SNOW_SIDE); }
    }
  }
}
