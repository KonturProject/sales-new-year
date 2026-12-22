import * as Phaser from 'phaser';
import type { GroupCode } from '@/engine/types';
import { DEPTH, DOOR_LEAF, K, KEY_W, P } from './layout';
import { hasFrame, TEX, TEXEL } from './textures';
import { tween } from './scenes/kit';

interface Open { key: string; left: Phaser.GameObjects.Image; right: Phaser.GameObjects.Image; room: Phaser.GameObjects.Image; glow: Phaser.GameObjects.Image | null; scale: number }

/** Створка открыта — видна узкой полосой у петли. */
const AJAR = 0.26;

/**
 * Двери домиков (спека 15.2): створки вырезаются из самой картинки площади и распахиваются на петлях, под ними — проём
 * с тёплым светом. Живут, только пока открыты: закрылась — картинки и текстура убраны, на экране снова сама площадь.
 */
export class Doors {
  private readonly shown = new Map<GroupCode, Open>();
  /** сколько раз открывались (для проверок) */
  opened = 0;

  constructor(private readonly scene: Phaser.Scene, private readonly low: boolean) {}

  get openNow(): GroupCode[] { return [...this.shown.keys()]; }

  async open(g: GroupCode): Promise<void> {
    if (this.shown.has(g) || !hasFrame(this.scene, TEX.plaza)) return;
    const d = this.make(g);
    this.shown.set(g, d);
    this.opened++;
    await this.swing(d, 0, 1, 460, 'Back.out');
  }

  async close(g: GroupCode): Promise<void> {
    const d = this.shown.get(g);
    if (!d) return;
    await this.swing(d, 1, 0, 380, 'Sine.in');
    if (this.shown.get(g) === d) this.drop(g);
  }

  /** Сразу закрыты (отмена финала, повтор, перезагрузка картины). */
  reset(): void { for (const g of this.openNow) this.drop(g); }

  private drop(g: GroupCode): void {
    const d = this.shown.get(g)!;
    this.shown.delete(g);
    for (const o of [d.left, d.right, d.room, d.glow]) { if (o) { this.scene.tweens.killTweensOf(o); o.destroy(); } }
    this.scene.textures.remove(d.key);
  }

  private async swing(d: Open, from: number, to: number, duration: number, ease: string): Promise<void> {
    const o = { k: from };
    await tween(this.scene, {
      targets: o, k: to, duration, ease,
      onUpdate: () => {
        if (!d.left.active) return;
        const k = Math.min(1.08, Math.max(0, o.k));
        const w = d.scale * (1 - (1 - AJAR) * k);
        d.left.scaleX = w;
        d.right.scaleX = w;
        // створка отвернулась от света площади — темнее
        const shade = Math.round(255 - 90 * Math.min(1, k));
        const tint = Phaser.Display.Color.GetColor(shade, shade, shade);
        d.left.setTint(tint);
        d.right.setTint(tint);
        d.glow?.setAlpha(0.3 * Math.min(1, k));
      },
    });
  }

  /** Дверь группы: слева на текстуре — створки, справа — проём. В лёгком режиме картинка площади вдвое меньше. */
  private make(g: GroupCode): Open {
    const { x, y, w, h, arch, skew, seam } = DOOR_LEAF[g];
    const src = this.scene.textures.get(TEX.plaza).getSourceImage() as HTMLImageElement;
    const s = src.width / KEY_W;
    const top = y + Math.min(0, arch ? 0 : skew);
    const tall = y + h + Math.max(0, skew) - top;
    const cw = Math.ceil(w * s);
    const ch = Math.ceil(tall * s);
    const key = `door-${g}`;
    if (this.scene.textures.exists(key)) this.scene.textures.remove(key);
    const tex = this.scene.textures.createCanvas(key, cw * 2 + 2, ch)!;
    const c = tex.getContext();
    const outline = (dx: number) => {
      const X = (v: number) => dx + (v - x) * s;
      const Y = (v: number) => (v - top) * s;
      c.beginPath();
      c.moveTo(X(x), Y(y + h));
      if (arch) {
        c.lineTo(X(x), Y(y + arch));
        c.ellipse(X(x + w / 2), Y(y + arch), (w / 2) * s, arch * s, 0, Math.PI, Math.PI * 2);
      } else {
        c.lineTo(X(x), Y(y));
        c.lineTo(X(x + w), Y(y + skew));
      }
      c.lineTo(X(x + w), Y(y + h + skew));
      c.closePath();
    };
    c.save();
    outline(0);
    c.clip();
    c.drawImage(src, x * s, top * s, w * s, tall * s, 0, 0, w * s, tall * s);
    c.restore();
    c.save();
    outline(cw + 2);
    c.clip();
    // тёплая комната: светло у порога, темнее к своду, по краю — тень откоса
    const mid = cw + 2 + cw / 2;
    const light = c.createRadialGradient(mid, ch * 0.72, 2, mid, ch * 0.72, ch * 0.75);
    light.addColorStop(0, '#fff0b8');
    light.addColorStop(0.35, '#ffc55e');
    light.addColorStop(0.75, '#c06a26');
    light.addColorStop(1, '#5a2c16');
    c.fillStyle = light;
    c.fillRect(cw + 2, 0, cw, ch);
    outline(cw + 2);
    c.strokeStyle = 'rgba(58,24,12,.85)';
    c.lineWidth = 3 * s;
    c.stroke();
    c.restore();
    tex.refresh();
    const cut = Math.round((seam - x) * s);
    tex.add('left', 0, 0, 0, cut, ch);
    tex.add('right', 0, cut, 0, cw - cut, ch);
    tex.add('room', 0, cw + 2, 0, cw, ch);
    const scale = K / s;
    const a = P(x, top);
    const img = (frame: string, px: number, ox: number, depth: number) => this.scene.add.image(px, a.y, key, frame).setOrigin(ox, 0).setScale(scale).setDepth(depth);
    const c0 = P(x + w / 2, y + h * 0.62);
    // свет из двери — поверх ночного тона, как окна; в лёгком режиме без него
    const glow = this.low ? null : this.scene.add.image(c0.x, c0.y, 'halo').setBlendMode(Phaser.BlendModes.ADD).setDepth(DEPTH.halo).setScale((h / 80) * TEXEL.halo).setAlpha(0);
    return { key, scale, glow, room: img('room', a.x, 0, DEPTH.bg + 1), left: img('left', a.x, 0, DEPTH.bg + 2), right: img('right', a.x + cw * scale, 1, DEPTH.bg + 2) };
  }
}
