/**
 * Лёгкий режим (просьба РГ 01.12): открытая вкладка с площадью грузит рабочий компьютер. В лёгком режиме — 30 кадров,
 * площадь в половинном разрешении, втрое меньше снега, вдвое меньше искр, без следов на снегу, без мерцания огней и
 * подсветки окон, реже дым. Маскоты, сцены, гирлянды и Гринч — как всегда. Выбор запоминается на этом компьютере.
 */
export const LIGHT_KEY = 'squareLight';

type Read = (key: string) => string | null;
type Write = (key: string, value: string | null) => void;

const safeRead = (read: Read): string | null => {
  try { return read(LIGHT_KEY); } catch { return null; }
};

/** Включён ли лёгкий режим: `?quality=low` / `?quality=high` в адресе сильнее запомненного выбора. */
export function lightMode(search: URLSearchParams, read: Read): boolean {
  const q = search.get('quality');
  if (q === 'low') return true;
  if (q === 'high') return false;
  return safeRead(read) === '1';
}

/** Переключить запомненный выбор; возвращает новое состояние. */
export function toggleLight(read: Read, write: Write): boolean {
  const next = safeRead(read) !== '1';
  try { write(LIGHT_KEY, next ? '1' : null); } catch { /* приватное окно: режим продержится до перезагрузки */ }
  return next;
}

/** Как долго кнопка видна после движения мыши: на ТВ мышью не водят — там её нет. */
const SHOW_MS = 3000;

/**
 * Кнопка «Лёгкий режим» в левом нижнем углу картинки: появляется, когда двигают мышью или касаются экрана, и через 3 с
 * прячется. Нажатие переключает режим и перезагружает площадь (частота, картинка и снег задаются при загрузке).
 */
export function lightButton(root: HTMLElement, on: boolean, onToggle: () => void): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'light-toggle';
  b.dataset.light = on ? 'on' : 'off';
  b.textContent = on ? 'Лёгкий режим включён · выключить' : 'Лёгкий режим';
  b.title = on
    ? 'Обычный режим: 60 кадров, полная картинка, больше снега и огоньков'
    : 'Меньше нагрузка на компьютер: 30 кадров, меньше снега и искр, без мерцания огней и следов на снегу. Маскоты и сцены — как всегда';
  b.addEventListener('click', onToggle);
  let timer = 0;
  const show = () => {
    b.classList.add('show');
    clearTimeout(timer);
    timer = window.setTimeout(() => { if (!b.matches(':hover')) b.classList.remove('show'); }, SHOW_MS);
  };
  addEventListener('pointermove', show, { passive: true });
  addEventListener('pointerdown', show, { passive: true });
  b.addEventListener('mouseleave', show);
  root.append(b);
  return b;
}
