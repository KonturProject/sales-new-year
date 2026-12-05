import { h } from '@/admin/dom';
import type { SoundEngine } from './engine';
import { writeSound } from './pref';
import './sound.css';

/** Кнопка «🔈 Звук» / «🔊 Звук»: включает и выключает звук поляны, выбор запоминается в браузере. */
export function soundButton(engine: SoundEngine, storage: Pick<Storage, 'setItem'>): HTMLButtonElement {
  const btn = h('button', { type: 'button', class: 'sound-btn', 'data-sound': '' });
  const paint = () => {
    btn.textContent = engine.on ? '🔊 Звук' : '🔈 Звук';
    btn.dataset.sound = engine.on ? 'on' : 'off';
    btn.setAttribute('aria-pressed', String(engine.on));
    btn.title = engine.on ? 'Звук включён — нажмите, чтобы выключить' : 'Звук выключен — нажмите, чтобы включить';
  };
  btn.addEventListener('click', () => {
    engine.setOn(!engine.on);
    writeSound(storage, engine.on);
    paint();
  });
  paint();
  return btn;
}
