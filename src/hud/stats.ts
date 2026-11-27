import type * as Phaser from 'phaser';
import { LOST } from '@/square/textures';

/** Строка `?stats=1`: кадры в секунду (средние, худшие 2 %, минимум), рендер, размер окна, видеокарта, потерянные картинки. */
export function startStats(game: Phaser.Game): void {
  const box = document.createElement('div');
  box.className = 'stats';
  box.textContent = 'Считаю кадры, 10 секунд…';
  document.body.append(box);
  let times: number[] = [];
  let last = performance.now();
  const all: number[] = [];
  const tick = (now: number) => { times.push(now - last); last = now; requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
  setInterval(() => {
    if (!times.length || document.hidden) { times = []; return; }
    const sorted = [...times].sort((a, b) => b - a);
    const worst = sorted[Math.floor(sorted.length * 0.02)] ?? sorted[0]!;
    const avg = (1000 * times.length) / times.reduce((a, b) => a + b, 0);
    all.push(avg);
    times = [];
    const gl = (game.renderer as unknown as { gl?: WebGLRenderingContext }).gl;
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    const gpu = gl && ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)).replace(/ANGLE \(|Direct3D.*$/g, '').slice(0, 46) : '';
    const lost = [
      LOST.missing.size ? `нет картинки: ${[...LOST.missing].join(', ')}` : '',
      LOST.recovered.size ? `догружено: ${[...LOST.recovered].join(', ')}` : '',
    ].filter(Boolean);
    box.textContent = [
      `${Math.round(avg)} к/с · худшие ${Math.round(1000 / worst)} · минимум ${Math.round(Math.min(...all))}`,
      gl ? 'WebGL' : 'Canvas', `${innerWidth}×${innerHeight}×${devicePixelRatio}`, gpu, ...lost,
    ].filter(Boolean).join(' · ');
  }, 10_000);
}
