import * as Phaser from 'phaser';
import { clearFrame, composite, createFrame, createFx, type Frame, type Fx, type FxModule } from '@/vendor/pixelfx/core/index.js';
import * as burst from '@/vendor/pixelfx/fx/explosions/firework-burst.js';
import * as rocket from '@/vendor/pixelfx/fx/explosions/firework-rocket.js';
import * as aurora from '@/vendor/pixelfx/fx/weather/aurora.js';
import * as confetti from '@/vendor/pixelfx/fx/ui/confetti.js';
import type { Salvo } from './finale/salute';
import { DEPTH, H, W } from './layout';

/** Ракета взлетает на 192 px кадра за 1,05 с, разрыв поднимается 0,42 с: старт — раньше залпа на это время. */
const ROCKET = { rise: 192, leadMs: 1050 } as const;
const BURST_LEAD_MS = 420;
/**
 * Сияние — во всю ширину верхней части площади (над лесом), полупрозрачное, **за ёлкой** (правка владельца 17.12):
 * слой выше ночной тонировки (цвет не гаснет), а силуэт ёлки из него вырезан маской.
 */
const AURORA = { w: 320, h: 180, share: 0.55, alpha: 0.8 } as const;

interface Live { fx: Fx; startAt: number }

/** Один холст pixelfx над площадью: кадр малого разрешения → текстура «ближайший пиксель» → картинка на `w×h` мира. */
class Layer {
  readonly frame: Frame;
  private readonly tex: Phaser.Textures.CanvasTexture;
  private readonly pixels: ImageData;
  readonly img: Phaser.GameObjects.Image;
  live: Live[] = [];

  constructor(scene: Phaser.Scene, key: string, fw: number, fh: number, dw: number, dh: number, depth: number) {
    this.frame = createFrame(fw, fh);
    this.tex = scene.textures.exists(key) ? (scene.textures.get(key) as Phaser.Textures.CanvasTexture) : scene.textures.createCanvas(key, fw, fh)!;
    this.tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
    this.pixels = this.tex.getContext().createImageData(fw, fh);
    this.img = scene.add.image(0, 0, key).setOrigin(0, 0).setDisplaySize(dw, dh).setDepth(depth).setVisible(false);
  }

  /** Шаг: эффекты, чьё время пришло, двигаются; кончившиеся убираются; кадр — в текстуру. Пусто — слой скрыт. */
  step(now: number, dtS: number): void {
    this.live = this.live.filter((l) => l.startAt > now || !l.fx.done());
    const on = this.live.filter((l) => l.startAt <= now);
    this.img.setVisible(on.length > 0);
    if (!on.length) return;
    clearFrame(this.frame);
    for (const l of on) {
      l.fx.update(dtS);
      l.fx.draw(this.frame);
    }
    composite(this.frame, this.pixels.data, null);
    this.tex.getContext().putImageData(this.pixels, 0, 0);
    this.tex.refresh();
  }
}

/**
 * Салют, северное сияние и конфетти финала (спека финала, раздел 9а) — эффекты pixelfx поверх площади, над тонировкой
 * суток (ночь их не гасит). Пока эффектов нет, слои скрыты и текстуры не обновляются.
 */
export class SkyFx {
  private readonly sky: Layer;
  private readonly glow: Layer;
  private now = 0;
  private auroraFx: Fx | null = null;

  /** `tree` — картинка ёлки: её силуэт вырезан из сияния (в лёгком режиме сияния нет). */
  constructor(scene: Phaser.Scene, readonly low: boolean, tree: Phaser.GameObjects.Image | null) {
    const [fw, fh] = low ? [480, 270] : [640, 360];
    this.glow = new Layer(scene, 'skyfx-aurora', AURORA.w, AURORA.h, W, H * AURORA.share, DEPTH.fx - 2);
    this.glow.img.setAlpha(AURORA.alpha);
    if (tree && !low) this.glow.img.enableFilters().filters?.external.addMask(tree, true);
    this.sky = new Layer(scene, 'skyfx-sky', fw, fh, W, H, DEPTH.fx - 1);
  }

  get active(): boolean {
    return this.sky.live.length > 0 || this.glow.live.length > 0;
  }

  /** Залпы по плану; кончается, когда погас последний. */
  salute(plan: readonly Salvo[]): Promise<void> {
    const { w, h } = this.sky.frame;
    for (const s of plan) {
      const x = s.x * w;
      const y = s.y * h;
      if (s.kind === 'rocket') {
        this.sky.live.push({ fx: createFx(rocket as FxModule, { x, y: y + ROCKET.rise, tips: s.palette, seed: Math.round(x * 31 + y) }), startAt: this.now + Math.max(0, s.atMs - ROCKET.leadMs) });
      } else {
        this.sky.live.push({ fx: createFx(burst as FxModule, { x, y, palette: s.palette, seed: Math.round(x * 17 + y) }), startAt: this.now + Math.max(0, s.atMs - BURST_LEAD_MS) });
      }
    }
    return new Promise((done) => {
      const check = () => (this.sky.live.length ? setTimeout(check, 200) : done());
      check();
    });
  }

  /** Северное сияние над лесом: включить — плавно появляется; выключить — тает. */
  aurora(on: boolean): void {
    if (this.low) return;
    if (on && !this.auroraFx) {
      this.auroraFx = createFx(aurora as FxModule, { x: AURORA.w / 2, y: AURORA.h });
      this.glow.live.push({ fx: this.auroraFx, startAt: this.now });
    } else if (!on && this.auroraFx) {
      this.auroraFx.stop();
      this.auroraFx = null;
    }
  }

  /** Хлопушки конфетти в точке (доли кадра площади). */
  confetti(x: number, y: number): void {
    const { w, h } = this.sky.frame;
    this.sky.live.push({ fx: createFx(confetti as FxModule, { x: x * w, y: y * h }), startAt: this.now });
  }

  update(dtMs: number): void {
    this.now += dtMs;
    if (!this.active) return;
    const dtS = Math.min(0.1, dtMs / 1000);
    this.glow.step(this.now, dtS);
    this.sky.step(this.now, dtS);
  }
}
