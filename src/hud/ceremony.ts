/**
 * Надписи церемонии финала поверх площади (спека финала, раздел 5): заголовок, итог филиала, плашка лучшего, грамота
 * номинации, фраза над четверыми, строка авторов музыки. Рисует страница: текст чёткий на любом ТВ. Только `textContent`.
 * Шаг церемонии — в `document.body.dataset.finaleAct` (для проверок).
 */
import { createGreetingHud, type GreetingHud } from './greeting';

export interface Diploma { title: string; note: string; groups: string }

export interface CeremonyHud {
  act(id: string): void;
  title(text: string | null): void;
  panel(text: string | null): void;
  plate(text: string | null): void;
  diploma(d: Diploma | null): void;
  phrase(text: string | null): void;
  credits(text: string | null): void;
  /** генеральный директор перед салютом (спека 16) */
  greeting: GreetingHud;
  /** всё убрать (отмена финала) */
  clear(): void;
}

const el = (cls: string) => Object.assign(document.createElement('div'), { className: cls });

/**
 * Фраза — табличка слева сверху (спека 14.6: не закрывает звезду и вывеску), не больше семи строк: длинная — мельче
 * шрифт (до 12 px).
 */
const PHRASE_LINES = 7;
function fitLines(e: HTMLElement): void {
  e.style.fontSize = '';
  const lines = () => {
    const cs = getComputedStyle(e);
    const pad = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
    return Math.round((e.getBoundingClientRect().height - pad) / parseFloat(cs.lineHeight));
  };
  let size = parseFloat(getComputedStyle(e).fontSize);
  while (lines() > PHRASE_LINES && size > 12) {
    size -= 2;
    e.style.fontSize = `${size}px`;
  }
}

export function createCeremonyHud(root: HTMLElement): CeremonyHud {
  const title = el('fin-title');
  const panel = el('fin-panel');
  const plate = el('fin-plate');
  const diploma = el('fin-diploma');
  const dTitle = el('fin-diploma-title');
  const dGroups = el('fin-diploma-groups');
  const dNote = el('fin-diploma-note');
  diploma.append(dTitle, dGroups, dNote);
  const phrase = el('fin-phrase');
  phrase.dataset.finalePhrase = '';
  const credits = el('fin-credits');
  for (const e of [title, panel, plate, diploma, phrase, credits]) root.append(e);
  const greeting = createGreetingHud(root);
  // окно поменяло размер — фраза снова по своим строкам
  addEventListener('resize', () => { if (phrase.classList.contains('on')) fitLines(phrase); });

  const show = (e: HTMLElement, on: boolean) => e.classList.toggle('on', on);
  const text = (e: HTMLElement, t: string | null) => {
    if (t !== null) e.textContent = t;
    show(e, t !== null);
  };
  const hud: CeremonyHud = {
    act(id) {
      if (id) document.body.dataset.finaleAct = id;
      else delete document.body.dataset.finaleAct;
    },
    title: (t) => text(title, t),
    panel: (t) => text(panel, t),
    plate: (t) => text(plate, t),
    diploma(d) {
      if (d) { dTitle.textContent = d.title; dGroups.textContent = d.groups; dNote.textContent = d.note; }
      show(diploma, d !== null);
    },
    phrase(t) {
      text(phrase, t);
      if (t !== null) fitLines(phrase);
    },
    credits: (t) => text(credits, t),
    greeting,
    clear() {
      for (const e of [title, panel, plate, diploma, phrase, credits]) show(e, false);
      greeting.step(null);
      hud.act('');
    },
  };
  return hud;
}
