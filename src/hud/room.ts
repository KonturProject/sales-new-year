import type { RoomPlace } from '@/engine/catalog';
import type { GroupCode } from '@/engine/types';
import { renderRoom } from '@/room/render';
import type { RoomView } from '@/room/view';

const div = (cls: string, text = '') => Object.assign(document.createElement('div'), { className: cls, textContent: text });
const done = (a: Animation) => a.finished.then(() => undefined, () => undefined);
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** Сколько ждать картинки комнаты, прежде чем проявить её (первая загрузка вещи в новом цвете — с сервера). */
const LOAD_MS = 2500;
/** Сколько после проявления комната по нажатию не закрывается щелчком (двойное нажатие). */
const CLICK_GUARD_MS = 400;
/** Фон и вещи загружены и раскодированы — или вышло время: комната не проявляется пустой рамкой. */
const loaded = (root: HTMLElement) =>
  Promise.race([Promise.all([...root.querySelectorAll('img')].map((i) => i.decode().catch(() => undefined))), sleep(LOAD_MS)]);

/**
 * Комната поверх площади на ТВ (волна 2б): табличка «СР5 · Йода — комната», сама комната (та же отрисовка, что на
 * странице РГ), маскот внутри раз в 8 с радуется. Покупка вещи — `pop`: вещь «выпрыгивает» на место.
 */
export function createRoomOverlay(root: HTMLElement): {
  show(v: RoomView, o: { title: string; sub: string; mascot: GroupCode; ms: number; pop?: RoomPlace }): Promise<void>;
  /** Просмотр по нажатию на домик: открыта, пока не нажмут на неё или Esc (не дольше `ms`); сцена закрывает её сразу. */
  view(v: RoomView, o: { title: string; sub: string; mascot: GroupCode; ms: number }): void;
  /** Закрыть просмотр без анимации (перед сценой). */
  closeView(): void;
  readonly open: boolean;
} {
  const layer = div('room-overlay');
  layer.hidden = true;
  const frame = div('room-frame');
  const plate = div('room-plate');
  const title = div('room-title');
  const sub = div('room-sub');
  plate.append(title, sub);
  const room = div('room-screen');
  frame.append(plate, room);
  layer.append(frame);
  const hint = div('room-hint', 'Нажмите, чтобы закрыть');
  root.append(layer);
  let open = false;
  /** открытый просмотр: закрыть его */
  let viewer: (() => void) | null = null;
  const fill = (v: RoomView, o: { title: string; sub: string; mascot: GroupCode; pop?: RoomPlace }) => {
    title.textContent = o.title;
    sub.textContent = o.sub;
    renderRoom(room, v, { mascot: o.mascot, pop: o.pop });
  };
  const closeView = () => viewer?.();

  return {
    get open() { return open; },
    closeView,
    view(v, o) {
      closeView();
      if (open) return;
      fill(v, o);
      open = true;
      const close = () => {
        if (viewer !== close) return;
        viewer = null;
        clearTimeout(timer);
        layer.removeEventListener('click', close);
        window.removeEventListener('keydown', onKey);
        layer.classList.remove('viewing');
        hint.remove();
        for (const a of layer.getAnimations()) a.cancel();
        layer.hidden = true;
        room.replaceChildren();
        open = false;
      };
      const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
      const timer = setTimeout(close, o.ms);
      viewer = close;
      window.addEventListener('keydown', onKey);
      // как и сцена, проявляется с загруженными картинками
      void loaded(room).then(() => {
        if (viewer !== close) return;
        layer.classList.add('viewing');
        frame.append(hint);
        layer.hidden = false;
        // второй щелчок двойного нажатия не должен сразу закрыть только что открытую комнату
        setTimeout(() => { if (viewer === close) layer.addEventListener('click', close); }, CLICK_GUARD_MS);
        layer.animate([{ opacity: 0, transform: 'scale(.94)' }, { opacity: 1, transform: 'none' }], { duration: 400, easing: 'cubic-bezier(.2,.8,.25,1)' });
      });
    },
    async show(v, o) {
      // сцена важнее просмотра: открытую по нажатию комнату закрываем сразу
      closeView();
      fill(v, o);
      open = true;
      await loaded(room);
      layer.hidden = false;
      await done(layer.animate([{ opacity: 0, transform: 'scale(.94)' }, { opacity: 1, transform: 'none' }], { duration: 500, easing: 'cubic-bezier(.2,.8,.25,1)', fill: 'forwards' }));
      const mascot = room.querySelector<HTMLElement>('.room-mascot');
      const joy = () => { mascot?.classList.remove('joy'); void mascot?.offsetWidth; mascot?.classList.add('joy'); };
      if (o.pop) setTimeout(joy, 650);
      const timer = setInterval(joy, 8000);
      await sleep(o.ms);
      clearInterval(timer);
      await done(layer.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 400, fill: 'forwards' }));
      for (const a of layer.getAnimations()) a.cancel();
      layer.hidden = true;
      // закрытая комната не держит узлы и картинки: ТВ работает весь день
      room.replaceChildren();
      open = false;
    },
  };
}
