import { H, W } from './layout';

/** Наезд камеры — не больше ×2 от общего плана: дальше картинка площади мылится. */
export const MAX_ZOOM = 2.0;

export interface CameraLike {
  setZoom(z: number): unknown;
  centerOn(x: number, y: number): unknown;
}
export interface Followed {
  x: number;
  y: number;
  lift: number;
}

/**
 * Камера площади: общий план, «посмотреть на точку», «следить за маскотом». Движение мягкое (экспонента с жёсткостью
 * `stiff`), площадь всегда заполняет экран, за края камера не выезжает.
 */
export class Rig {
  private x = W / 2;
  private y = H / 2;
  private z = 1;
  private tx = W / 2;
  private ty = H / 2;
  private tz = 1;
  private stiff = 2.1;
  private target: Followed | null = null;
  private fitted = false;

  constructor(private readonly cam: CameraLike, private readonly size: () => { width: number; height: number }) {}

  /** Масштаб общего плана: узкое окно — вся площадь по ширине, иначе площадь заполняет экран. */
  fit(): number {
    const { width, height } = this.size();
    return width / height < 1.5 ? width / W : Math.max(width / W, height / H);
  }

  wide(stiff = 1.5): void {
    this.look(W / 2, H / 2, 1, stiff);
  }

  look(x: number, y: number, zoom: number, stiff = 2.1): void {
    this.target = null;
    this.tx = x;
    this.ty = y;
    this.tz = Math.min(zoom, MAX_ZOOM);
    this.stiff = stiff;
  }

  follow(m: Followed, zoom: number, stiff = 3): void {
    this.target = m;
    this.tz = Math.min(zoom, MAX_ZOOM);
    this.stiff = stiff;
  }

  /** Сразу на общий план (базовая линия, смена размера окна). */
  snap(): void {
    this.wide();
    this.x = this.tx;
    this.y = this.ty;
    this.z = this.tz;
  }

  update(dtMs: number): void {
    const fit = this.fit();
    if (!this.fitted) { this.fitted = true; this.z = 1; }
    if (this.target) {
      this.tx = this.target.x;
      this.ty = this.target.y - 220 - this.target.lift * 0.85;
    }
    const k = 1 - Math.exp(-(Math.min(dtMs, 50) / 1000) * this.stiff);
    this.x += (this.tx - this.x) * k;
    this.y += (this.ty - this.y) * k;
    this.z *= Math.exp(Math.log(this.tz / this.z) * k);
    const zoom = fit * this.z;
    const { width, height } = this.size();
    const hw = width / 2 / zoom;
    const hh = height / 2 / zoom;
    const cx = hw * 2 >= W ? W / 2 : Math.min(Math.max(this.x, hw), W - hw);
    const cy = hh * 2 >= H ? H / 2 + (hh - H / 2) * 0.35 : Math.min(Math.max(this.y, hh), H - hh);
    this.cam.setZoom(zoom);
    this.cam.centerOn(cx, cy);
  }
}
