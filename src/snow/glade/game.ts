import * as Phaser from 'phaser';
import type { CandyEvent } from '@/engine/snow';
import type { FinalView, GladeView } from '../view';
import { GladeScene } from './GladeScene';

export interface GladeGame {
  update(v: GladeView, events: CandyEvent[]): void;
  /** Финал недели; `done` — когда он кончился или доведён сразу (свернули, вкладка скрыта). */
  playFinal(f: FinalView, done: () => void): void;
  /** «Свернуть»: цикл спит, сцена не уничтожается. */
  sleep(): void;
  /** «Развернуть» снова: начатые падения доводятся сразу, без догоняющей симуляции. */
  wake(): void;
  destroy(): void;
}

/**
 * Поляна на Phaser в `parent`: 30 к/с, Matter из сборки Phaser, размер — по коробке. Отдельный чанк: грузится по
 * первому «Развернуть» и сразу — на странице руководства. Ошибка загрузки картинок — отказ промиса.
 */
export function createGladeGame(parent: HTMLElement): Promise<GladeGame> {
  return new Promise((resolve, reject) => {
    let asleep = false;
    const scene = new GladeScene(parent, () => resolve(api), (e) => {
      reject(e);
      game.destroy(true);
    });
    const game = new Phaser.Game({
      type: Phaser.AUTO, parent, banner: false, backgroundColor: '#1b2560', audio: { noAudio: true },
      scale: { mode: Phaser.Scale.RESIZE, width: parent.clientWidth || 960, height: parent.clientHeight || 540 },
      fps: { target: 30, limit: 30 },
      physics: { default: 'matter', matter: { gravity: { x: 0, y: 1.2 }, enableSleeping: true } },
      render: { antialias: true, powerPreference: 'low-power' },
      scene,
    });
    // для замеров (tools/perf-snow.mjs): частота — по счётчику обновлений сцены
    (window as unknown as { __glade?: GladeScene }).__glade = scene;
    const api: GladeGame = {
      update: (v, events) => scene.apply(v, asleep ? [] : events),
      playFinal: (f, done) => scene.playFinal(f, done),
      sleep: () => {
        scene.finishFinal();
        asleep = true;
        game.loop.sleep();
      },
      wake: () => {
        asleep = false;
        game.loop.wake();
        scene.settleAll();
      },
      destroy: () => game.destroy(true),
    };
  });
}
