import type { FinaleMusic } from '@/square/FinaleMusic';
import { writeSquareSound } from '@/square/finale/music';

/** Как долго кнопка видна после движения мыши: на ТВ мышью не водят — там её нет, пока не подвинут мышь. */
const SHOW_MS = 3000;

/**
 * Кнопка «🔈 Звук» / «🔊 Звук» над кнопкой «Лёгкий режим» (спека финала, раздел 9): музыка церемонии финала, по
 * умолчанию выключена, выбор помнит этот браузер. На площади появляется при движении мыши, в окне репетиции видна всегда.
 */
export function soundButton(root: HTMLElement, music: FinaleMusic, storage: Pick<Storage, 'setItem'>, always: boolean): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'sound-toggle';
  const paint = () => {
    b.textContent = music.on ? '🔊 Звук' : '🔈 Звук';
    b.dataset.sound = music.on ? 'on' : 'off';
    b.setAttribute('aria-pressed', String(music.on));
    b.title = music.on ? 'Музыка финала включена — нажмите, чтобы выключить' : 'Музыка финала выключена — нажмите, чтобы включить';
  };
  b.addEventListener('click', () => {
    music.setOn(!music.on);
    writeSquareSound(storage, music.on);
    paint();
  });
  paint();
  if (always) b.classList.add('show');
  else {
    let timer = 0;
    const show = () => {
      b.classList.add('show');
      clearTimeout(timer);
      timer = window.setTimeout(() => { if (!b.matches(':hover')) b.classList.remove('show'); }, SHOW_MS);
    };
    addEventListener('pointermove', show, { passive: true });
    addEventListener('pointerdown', show, { passive: true });
    b.addEventListener('mouseleave', show);
  }
  root.append(b);
  return b;
}
