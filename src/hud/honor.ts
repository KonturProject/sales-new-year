import type { GroupCode } from '@/engine/types';
import { SCROLL_ART } from '@/square/art';
import { GROUP_STYLE } from '@/square/layout';

/** Что показать в свитке облёта: кому посвящена игрушка, чья группа, что за игрушка, записка РГ (пустая — без записки). */
export interface HonorCard {
  name: string;
  group: GroupCode;
  toy: string;
  note: string;
}

/** Строки свитка облёта. */
export function honorLines(c: HonorCard): { title: string; name: string; note: string | null; sign: string } {
  const note = c.note.trim();
  return {
    title: 'В честь',
    name: c.name,
    note: note ? `«${note}»` : null,
    sign: `${c.group} · ${GROUP_STYLE[c.group].name} · игрушка «${c.toy}»`,
  };
}

/** Точка экрана (px окна), откуда свиток слетает и куда возвращается: свиточек у игрушки на ёлке. */
export interface ScreenPt { x: number; y: number }

const PAPER = SCROLL_ART.paper;
const ROD = SCROLL_ART.rod;
/** бумага свитка: 1316×565 */
const PAPER_RATIO = 565 / 1316;
const MS = { fly: 750, unroll: 1100, hold: 4200, roll: 650, back: 650 } as const;

const div = (cls: string, text = '') => Object.assign(document.createElement('div'), { className: cls, textContent: text });
const done = (a: Animation) => a.finished.then(() => undefined, () => undefined);

/**
 * Свиток облёта поверх площади (правка владельца 01.12): свёрнутый свиток слетает с игрушки, растёт к центру экрана,
 * разворачивается между двумя палочками, держится, сворачивается и возвращается на игрушку. Рисует страница, а не Phaser:
 * текст чёткий на любом экране и не занимает память текстур.
 */
export function createHonor(root: HTMLElement): { show(card: HonorCard, from: ScreenPt | null): Promise<void>; readonly open: boolean } {
  const layer = div('honor');
  layer.hidden = true;
  const roll = div('honor-roll');
  const rod = () => Object.assign(document.createElement('img'), { className: 'honor-rod', src: ROD, alt: '' });
  const paper = div('honor-paper');
  const sheet = Object.assign(document.createElement('img'), { className: 'honor-sheet', src: PAPER, alt: '' });
  const text = div('honor-text');
  paper.append(sheet, text);
  roll.append(rod(), paper, rod());
  layer.append(roll);
  root.append(layer);
  let open = false;

  return {
    get open() { return open; },
    async show(card, from) {
      const l = honorLines(card);
      text.replaceChildren(div('honor-title', l.title), div('honor-name', l.name), ...(l.note ? [div('honor-note', l.note)] : []), div('honor-sign', l.sign));
      open = true;
      layer.hidden = false;
      paper.style.height = '0px';
      text.style.opacity = '0';
      // откуда лететь: от свиточка на ёлке к центру окна
      const box = roll.getBoundingClientRect();
      const cx = box.left + box.width / 2;
      const cy = innerHeight / 2;
      const dx = from ? from.x - cx : 0;
      const dy = from ? from.y - cy : 0;
      const small = `translate(${dx}px, ${dy}px) scale(0.06)`;
      await done(roll.animate([{ transform: small, opacity: 0.4 }, { transform: 'none', opacity: 1 }], { duration: MS.fly, easing: 'cubic-bezier(.2,.8,.25,1)', fill: 'forwards' }));
      const full = `${Math.round(paper.clientWidth * PAPER_RATIO)}px`;
      const unroll = paper.animate([{ height: '0px' }, { height: full }], { duration: MS.unroll, easing: 'cubic-bezier(.45,.05,.35,1)', fill: 'forwards' });
      const showText = text.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 500, delay: MS.unroll * 0.6, fill: 'forwards' });
      await Promise.all([done(unroll), done(showText)]);
      await new Promise((r) => setTimeout(r, MS.hold));
      text.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 250, fill: 'forwards' });
      await done(paper.animate([{ height: full }, { height: '0px' }], { duration: MS.roll, easing: 'cubic-bezier(.55,0,.6,1)', fill: 'forwards' }));
      await done(roll.animate([{ transform: 'none', opacity: 1 }, { transform: small, opacity: 0 }], { duration: MS.back, easing: 'cubic-bezier(.5,0,.75,.2)', fill: 'forwards' }));
      for (const a of [...roll.getAnimations(), ...paper.getAnimations(), ...text.getAnimations()]) a.cancel();
      layer.hidden = true;
      open = false;
    },
  };
}
