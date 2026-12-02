import type { GroupCode } from '@/engine/types';
import { ART, iconPath } from '@/square/art';
import { K, TOY_SIZE, TREE } from '@/square/layout';
import type { Box } from './layout';
import { treeGeometry } from './treeGeometry';
import type { RoomView } from './view';
import './room.css';

/** Игрушка на копии ёлки — той же доли высоты ёлки, что на площади. */
const TOY_FRAC = TOY_SIZE / (TREE.height * K);
const FRAME = 16 / 9;

const el = (tag: string, cls: string): HTMLElement => Object.assign(document.createElement(tag), { className: cls });
const img = (cls: string, src: string): HTMLImageElement => Object.assign(document.createElement('img'), { className: cls, src, alt: '', draggable: false });

/** Рамка в кадре: центр по x, низ по y, ширина (высоту даёт картинка или aspect-ratio). */
function place(e: HTMLElement, b: Box, z = b.z): void {
  e.style.left = `${(b.x - b.w / 2) * 100}%`;
  e.style.width = `${b.w * 100}%`;
  e.style.bottom = `${(1 - b.y) * 100}%`;
  e.style.zIndex = String(z);
}

/** Мягкая тень касания под вещью: на полу — шире и выше, на подоконнике — узкая и плоская. */
function shadow(b: Box, flat: boolean): HTMLElement {
  const s = el('div', 'room-shadow');
  const w = b.w * (flat ? 0.8 : 0.92);
  s.style.left = `${(b.x - w / 2) * 100}%`;
  s.style.width = `${w * 100}%`;
  s.style.height = `${w * (flat ? 0.09 : 0.16) * FRAME * 100}%`;
  s.style.bottom = `${(1 - b.y - w * (flat ? 0.025 : 0.05) * FRAME) * 100}%`;
  s.style.zIndex = String(b.z - 1);
  return s;
}

/**
 * Комната поверх страницы (DOM): фон, вещи по глубине с тенями касания, копия общей ёлки с игрушками группы на их местах,
 * маскот, тёплый свет и затемнение краёв. Одна и та же на странице РГ (примерка) и на ТВ (оверлей HUD).
 * `pop` — новая вещь «выпрыгивает» на место.
 */
export function renderRoom(root: HTMLElement, v: RoomView, o: { mascot?: GroupCode; pop?: string } = {}): void {
  root.classList.add('room');
  root.dataset.group = v.group;
  const parts: HTMLElement[] = [img('room-bg', v.bg)];
  for (const t of v.things) {
    const e = img(`room-thing${o.pop === t.place ? ' pop' : ''}${t.flat ? ' flat' : ''}`, t.art);
    e.dataset.place = t.place;
    place(e, t.box);
    if (t.shadow) parts.push(shadow(t.box, t.box.z < 100));
    parts.push(e);
  }
  const tree = el('div', 'room-tree');
  place(tree, v.tree);
  const treeImg = img('room-tree-img', ART.tree);
  const toys = el('div', 'room-toys');
  tree.append(treeImg, toys);
  parts.push(shadow(v.tree, false), tree);
  if (o.mascot) {
    const m = el('div', 'room-mascot');
    place(m, v.mascot);
    m.style.backgroundImage = `url(${ART.mascots[o.mascot]})`;
    // у Гринча лист в 4 ряда (его проделки), у остальных — в 2; кадр «стоит» — 5-й, «радуется» — 8-й
    const rows = o.mascot === 'СР3' ? 4 : 2;
    m.style.backgroundSize = `400% ${rows * 100}%`;
    m.style.setProperty('--row', `${100 / (rows - 1)}%`);
    parts.push(shadow({ ...v.mascot, w: v.mascot.w * 0.8 }, false), m);
  }
  const light = el('div', 'room-light');
  light.style.background = v.glows
    .map((g) => `radial-gradient(ellipse ${g.r * 100}% ${g.r * FRAME * 100}% at ${g.x * 100}% ${g.y * 100}%, rgba(255, 160, 70, .32), transparent 70%)`)
    .join(', ');
  parts.push(light, el('div', 'room-vignette'));
  const hlBox = v.highlight ? v.things.find((t) => t.place === v.highlight)?.box : undefined;
  if (hlBox) {
    const hl = el('div', 'room-hl');
    const pad = 0.012;
    place(hl, { ...hlBox, w: hlBox.w + pad * 2, y: Math.min(1, hlBox.y + pad) }, 5000);
    hl.style.height = `${(hlBox.h + pad * 2 * FRAME) * 100}%`;
    parts.push(hl);
  }
  root.replaceChildren(...parts);
  void treeGeometry().then((g) => {
    if (!toys.isConnected) return;
    for (const t of v.toys) {
      const p = g.slots[t.slot - 1];
      if (!p) continue;
      const e = img('room-toy', iconPath(t.art));
      e.style.left = `${(p.x / g.w) * 100}%`;
      e.style.top = `${(p.y / g.h) * 100}%`;
      e.style.height = `${TOY_FRAC * 100}%`;
      toys.append(e);
    }
  }).catch(() => { /* без мест на ёлке комната всё равно видна */ });
}
