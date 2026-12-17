// Типы того, что площадь берёт из pixelfx (сам код — index.js рядом, не меняем).
export interface Frame { w: number; h: number; ox: number; oy: number; color: Uint32Array; light: Uint32Array }
export interface FxMeta { name: string; size?: [number, number]; origin?: [number, number]; duration?: number; loop?: boolean; options?: Record<string, unknown> }
export interface FxModule { meta: FxMeta }
export interface FxOptions { x?: number; y?: number; flip?: boolean; angle?: number; seed?: number; palette?: string[]; light?: number; [k: string]: unknown }
export interface Fx {
  readonly meta: FxMeta;
  readonly t: number;
  update(dt: number): void;
  draw(frame: Frame, layer?: 'back' | 'front'): void;
  stop(): void;
  done(): boolean;
}
export function createFrame(w: number, h: number, ox?: number, oy?: number): Frame;
export function clearFrame(f: Frame): Frame;
export function createFx(mod: FxModule, o?: FxOptions): Fx;
export function composite(f: Frame, out: Uint8ClampedArray, bg?: number | Uint32Array | null, lightK?: number): Uint8ClampedArray;
