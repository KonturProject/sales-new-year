import * as Phaser from 'phaser';
import { GROUPS } from '@/engine/types';
import { ART, CELL } from './art';

/** Ключи картинок сцены. Лист маскота группы — `mascot-СР1` и т. д. */
export const TEX = { plaza: 'plaza', tree: 'tree', toys: 'toys', things: 'things', lead: 'lead' } as const;
export const mascotKey = (g: string) => `mascot-${g}`;

type File = { key: string; url: string; kind: 'image' | 'sheet' | 'atlas'; data?: string };

const files = (): File[] => [
  { key: TEX.plaza, url: ART.plaza, kind: 'image' },
  { key: TEX.tree, url: ART.tree, kind: 'image' },
  { key: TEX.toys, url: ART.toys.image, kind: 'atlas', data: ART.toys.frames },
  { key: TEX.things, url: ART.things.image, kind: 'atlas', data: ART.things.frames },
  { key: TEX.lead, url: ART.lead, kind: 'sheet' },
  ...GROUPS.map((g): File => ({ key: mascotKey(g), url: ART.mascots[g], kind: 'sheet' })),
];

/** Картинки, которые не загрузились, и догрузившиеся позже (для строки `?stats=1` и проверок). */
export const LOST = { missing: new Set<string>(), recovered: new Set<string>() };

function queue(load: Phaser.Loader.LoaderPlugin, f: File, suffix = ''): void {
  if (f.kind === 'image') load.image(f.key, f.url + suffix);
  else if (f.kind === 'sheet') load.spritesheet(f.key, f.url + suffix, { frameWidth: CELL.w, frameHeight: CELL.h });
  else load.atlas(f.key, f.url + suffix, f.data! + suffix);
}

/** В `preload`: все картинки площади; сбой запоминается, а не ломает сцену. */
export function loadArt(scene: Phaser.Scene): void {
  scene.load.maxRetries = 3;
  scene.load.on('loaderror', (f: Phaser.Loader.File) => LOST.missing.add(f.key));
  for (const f of files()) queue(scene.load, f);
}

/**
 * Не загрузилось — ещё попытки через 2, 4, 6… секунд (сбой сети на минуту не должен оставить экран без маскота).
 * `onLoaded` получает ключи, которые появились.
 */
export function reloadLost(scene: Phaser.Scene, onLoaded: (keys: string[]) => void, attempt = 1): void {
  const lost = files().filter((f) => !scene.textures.exists(f.key));
  if (!lost.length || attempt > 8) return;
  scene.time.delayedCall(2000 * attempt, () => {
    for (const f of lost) queue(scene.load, f, `?retry=${attempt}`);
    scene.load.once('complete', () => {
      const got = lost.filter((f) => scene.textures.exists(f.key)).map((f) => f.key);
      for (const k of got) { LOST.missing.delete(k); LOST.recovered.add(k); }
      if (got.length) onLoaded(got);
      reloadLost(scene, onLoaded, attempt + 1);
    });
    scene.load.start();
  });
}

/** Есть ли кадр (атласа или листа): без него объект не создаём — квадрата «нет текстуры» на экране не бывает. */
export function hasFrame(scene: Phaser.Scene, key: string, frame?: string | number): boolean {
  if (!scene.textures.exists(key)) return false;
  return frame === undefined || scene.textures.get(key).has(String(frame));
}

/** Текстуры, которые рисует код: снег, свет, дым, тень-овал, следы, искры, бант, лампочка, монета. */
export function makeTextures(scene: Phaser.Scene): void {
  if (scene.textures.exists('flake')) return;
  const canvas = (key: string, w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) => {
    const t = scene.textures.createCanvas(key, w, h)!;
    draw(t.getContext());
    t.refresh();
  };
  const radial = (key: string, size: number, stops: [number, string][]) => canvas(key, size, size, (c) => {
    const r = c.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    for (const [o, col] of stops) r.addColorStop(o, col);
    c.fillStyle = r;
    c.fillRect(0, 0, size, size);
  });
  radial('flake', 32, [[0, 'rgba(255,255,255,1)'], [0.45, 'rgba(255,255,255,.95)'], [1, 'rgba(255,255,255,0)']]);
  radial('halo', 256, [[0, 'rgba(255,214,130,1)'], [0.25, 'rgba(255,190,90,.55)'], [1, 'rgba(255,170,60,0)']]);
  radial('smoke', 96, [[0, 'rgba(226,226,250,.75)'], [0.6, 'rgba(216,214,245,.4)'], [1, 'rgba(210,210,245,0)']]);
  radial('shadow', 160, [[0, 'rgba(38,30,92,.95)'], [0.6, 'rgba(38,30,92,.55)'], [1, 'rgba(38,30,92,0)']]);
  canvas('mound', 640, 240, (c) => {
    const g = c.createRadialGradient(320, 100, 20, 320, 120, 320);
    g.addColorStop(0, '#f1eeff'); g.addColorStop(0.62, '#d9d4fb'); g.addColorStop(0.86, 'rgba(196,188,246,.9)'); g.addColorStop(1, 'rgba(190,182,242,0)');
    c.setTransform(1, 0, 0, 0.375, 0, 0); c.fillStyle = g; c.beginPath(); c.arc(320, 320, 318, 0, 7); c.fill();
  });
  canvas('print', 18, 12, (c) => { c.fillStyle = '#6f68b4'; c.beginPath(); c.ellipse(9, 6, 8, 5, 0, 0, 7); c.fill(); });
  canvas('spark', 40, 40, (c) => {
    c.fillStyle = '#fff6cf'; c.translate(20, 20); c.beginPath();
    for (let i = 0; i < 8; i++) { const r = i % 2 ? 4 : 19; const a = (i * Math.PI) / 4; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
    c.closePath(); c.fill();
  });
  canvas('bow', 64, 40, (c) => {
    c.fillStyle = '#fff'; c.strokeStyle = '#3b2415'; c.lineWidth = 3; c.lineJoin = 'round';
    const tri = (s: number) => {
      c.beginPath(); c.moveTo(32, 18); c.quadraticCurveTo(32 + s * 14, -2, 32 + s * 28, 6); c.quadraticCurveTo(32 + s * 30, 20, 32 + s * 26, 32);
      c.quadraticCurveTo(32 + s * 14, 32, 32, 20); c.fill(); c.stroke();
    };
    tri(-1); tri(1); c.beginPath(); c.arc(32, 19, 7, 0, 7); c.fill(); c.stroke();
  });
  canvas('bulb', 26, 32, (c) => {
    c.fillStyle = '#fff'; c.strokeStyle = '#33200f'; c.lineWidth = 2; c.beginPath(); c.ellipse(13, 18, 9, 12, 0, 0, 7); c.fill(); c.stroke();
    c.fillStyle = '#4a3320'; c.fillRect(8, 1, 10, 7);
  });
  // снежинка и ключик: валюты домика в сцене «итоги утра»
  canvas('snowflake', 48, 48, (c) => {
    c.translate(24, 24); c.strokeStyle = '#3d5fa8'; c.lineCap = 'round';
    for (const [w, col] of [[7, '#3d5fa8'], [3.5, '#ffffff']] as const) {
      c.lineWidth = w; c.strokeStyle = col;
      for (let i = 0; i < 6; i++) {
        c.save(); c.rotate((i * Math.PI) / 3);
        c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -19); c.moveTo(0, -11); c.lineTo(-6, -16); c.moveTo(0, -11); c.lineTo(6, -16); c.stroke();
        c.restore();
      }
    }
  });
  canvas('key', 56, 28, (c) => {
    c.fillStyle = '#f5c451'; c.strokeStyle = '#7d4f14'; c.lineWidth = 3;
    c.beginPath(); c.arc(13, 14, 9, 0, 7); c.fill(); c.stroke();
    c.fillRect(21, 11, 28, 6); c.strokeRect(21, 11, 28, 6);
    c.fillRect(40, 17, 5, 7); c.strokeRect(40, 17, 5, 7); c.fillRect(32, 17, 5, 5); c.strokeRect(32, 17, 5, 5);
    c.fillStyle = '#7d4f14'; c.beginPath(); c.arc(13, 14, 3.5, 0, 7); c.fill();
  });
  canvas('coin', 48, 48, (c) => {
    c.fillStyle = '#f5c451'; c.strokeStyle = '#7d4f14'; c.lineWidth = 3; c.beginPath(); c.arc(24, 24, 20, 0, 7); c.fill(); c.stroke();
    c.strokeStyle = '#c98f2a'; c.beginPath(); c.arc(24, 24, 14, 0, 7); c.stroke();
    c.fillStyle = '#fff1bd'; c.beginPath();
    for (let i = 0; i < 10; i++) { const r = i % 2 ? 4 : 10; const a = -Math.PI / 2 + (i * Math.PI) / 5; c.lineTo(24 + Math.cos(a) * r, 24 + Math.sin(a) * r); }
    c.closePath(); c.fill();
  });
}
