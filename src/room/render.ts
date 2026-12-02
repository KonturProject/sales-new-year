import type { GroupCode } from '@/engine/types';
import { ART, iconPath } from '@/square/art';
import { K, TOY_SIZE, TREE } from '@/square/layout';
import { PLACE_BOX, TREE_BOX, type RoomBox } from './layout';
import { treeGeometry } from './treeGeometry';
import type { RoomView } from './view';
import './room.css';

/** Игрушка на копии ёлки — той же доли высоты ёлки, что на площади. */
const TOY_FRAC = TOY_SIZE / (TREE.height * K);

const el = (tag: string, cls: string): HTMLElement => Object.assign(document.createElement(tag), { className: cls });
const img = (cls: string, src: string): HTMLImageElement => Object.assign(document.createElement('img'), { className: cls, src, alt: '', draggable: false });

function place(e: HTMLElement, b: RoomBox): void {
  e.style.left = `${(b.x - b.w / 2) * 100}%`;
  e.style.width = `${b.w * 100}%`;
  e.style.bottom = `${(1 - b.y) * 100}%`;
  e.style.zIndex = String(Math.round(b.z * 10));
}

/**
 * Комната поверх страницы (DOM): фон, вещи по глубине, копия общей ёлки с игрушками группы на их местах, маскот.
 * Одна и та же на странице РГ (примерка) и на ТВ (оверлей HUD). `pop` — новая вещь «выпрыгивает» на место.
 */
export function renderRoom(root: HTMLElement, v: RoomView, o: { mascot?: GroupCode; pop?: string } = {}): void {
  root.classList.add('room');
  root.dataset.group = v.group;
  const parts: HTMLElement[] = [img('room-bg', v.bg)];
  for (const t of v.things) {
    const e = img(`room-thing${o.pop === t.place ? ' pop' : ''}${t.place === 'rug' ? ' flat' : ''}`, t.art);
    e.dataset.place = t.place;
    place(e, t.box);
    parts.push(e);
  }
  const tree = el('div', 'room-tree');
  place(tree, TREE_BOX);
  const treeImg = img('room-tree-img', ART.tree);
  const toys = el('div', 'room-toys');
  tree.append(treeImg, toys);
  parts.push(tree);
  if (v.highlight) {
    const hl = el('div', 'room-hl');
    place(hl, { ...PLACE_BOX[v.highlight], z: 20 });
    hl.style.height = `${PLACE_BOX[v.highlight].w * 100 * (16 / 9) * 0.7}%`;
    parts.push(hl);
  }
  if (o.mascot) {
    const m = el('div', 'room-mascot');
    m.style.backgroundImage = `url(${ART.mascots[o.mascot]})`;
    // у Гринча лист в 4 ряда (его проделки), у остальных — в 2; кадр «стоит» — 5-й, «радуется» — 8-й
    const rows = o.mascot === 'СР3' ? 4 : 2;
    m.style.backgroundSize = `400% ${rows * 100}%`;
    m.style.setProperty('--row', `${100 / (rows - 1)}%`);
    parts.push(m);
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
