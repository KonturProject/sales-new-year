/**
 * Генеральный директор перед салютом (спека финала, раздел 16): большая фигура выглядывает снизу экрана, над головой —
 * облачко с фразой. Слой страницы поверх площади: чёткий на любом ТВ и не тратит видеопамять площади. Двигает его сцена
 * (`place` в её твинах), здесь — только показ. Шаг — в `document.body.dataset.greeting` (для проверок).
 */
import type { Look } from '@/square/finale/looks';

export type GreetStep = 'peek' | 'rise' | 'say' | 'cheer' | 'leave';

export interface GreetingHud {
  /** картинки выбранного наряда — в начале церемонии; не пришли — `ready` остаётся `false` */
  load(look: Look): void;
  readonly ready: boolean;
  /** `null` — убрать всё сразу */
  step(s: GreetStep | null): void;
  /** `k` — насколько вырос: 0 спрятан, 1 по пояс; `sway` — покачивание, градусы */
  place(k: number, sway: number): void;
  say(text: string | null): void;
}

const POSES = ['wave', 'cheer'] as const;
/** Сдвиг вниз, при котором фигура целиком под краем, % её роста (низ и так утоплен под край, см. hud.css). */
const HIDDEN = 90;
const MIN_FONT = 16;

export function createGreetingHud(root: HTMLElement): GreetingHud {
  const layer = document.createElement('div');
  layer.className = 'fin-greet';
  const fig = document.createElement('div');
  fig.className = 'fin-greet-fig';
  const pics = POSES.map((p) => Object.assign(new Image(), { alt: '', className: p }));
  fig.append(...pics);
  const bubble = document.createElement('div');
  bubble.className = 'fin-bubble';
  layer.append(fig, bubble);
  root.append(layer);

  let look: Look | null = null;
  let ready = false;
  let tries = 0;
  /** облачко не выше места над головой: длинная фраза — мельче шрифт */
  const fit = () => {
    bubble.style.fontSize = '';
    let size = parseFloat(getComputedStyle(bubble).fontSize);
    const room = parseFloat(getComputedStyle(bubble).getPropertyValue('--room')) / 100 * layer.clientHeight;
    while (bubble.offsetHeight > room && size > MIN_FONT) {
      size -= 1;
      bubble.style.fontSize = `${size}px`;
    }
  };
  addEventListener('resize', () => { if (bubble.classList.contains('on')) fit(); });
  return {
    load(want) {
      if (want === look) return;
      look = want;
      ready = false;
      // после сбоя браузер помнит битую картинку — просим заново
      const retry = tries ? `?r=${tries}` : '';
      pics.forEach((img, i) => { img.src = `assets/finale/director-${want}-${POSES[i]}.webp${retry}`; });
      Promise.all(pics.map((img) => img.decode())).then(
        () => { if (look === want) ready = true; },
        () => { if (look === want) { look = null; tries++; } },
      );
    },
    get ready() { return ready; },
    step(s) {
      layer.classList.toggle('on', s !== null);
      layer.classList.toggle('cheer', s === 'cheer' || s === 'leave');
      if (s) document.body.dataset.greeting = s;
      else { delete document.body.dataset.greeting; bubble.classList.remove('on'); }
    },
    place(k, sway) { fig.style.transform = `translateY(${((1 - k) * HIDDEN).toFixed(2)}%) rotate(${sway.toFixed(2)}deg)`; },
    say(text) {
      if (text !== null) { bubble.textContent = text; fit(); }
      bubble.classList.toggle('on', text !== null);
    },
  };
}
