/**
 * Окно предпросмотра финала (спека финала, раздел 8): полоса с кнопками поверх площади и надпись, если окно открыли
 * не из админки. Текст — только `textContent`.
 */
const el = (tag: string, cls: string, text = '') => Object.assign(document.createElement(tag), { className: cls, textContent: text });

/** Полоса сверху: «Предпросмотр финала — экраны ТВ его не видят» и кнопки. */
export function previewBar(root: HTMLElement, o: { replay: () => void; fullscreen: () => void }): HTMLElement {
  const bar = el('div', 'preview-bar');
  bar.dataset.previewBar = '';
  const replay = el('button', 'preview-btn', 'Сыграть ещё раз') as HTMLButtonElement;
  replay.type = 'button';
  replay.addEventListener('click', o.replay);
  const full = el('button', 'preview-btn', 'Во весь экран') as HTMLButtonElement;
  full.type = 'button';
  full.addEventListener('click', o.fullscreen);
  bar.append(el('span', 'preview-title', 'Предпросмотр финала — экраны ТВ его не видят'), replay, full);
  root.append(bar);
  return bar;
}

/** Окно открыто напрямую: данных нет, на сервер не ходим. */
export function previewMissing(root: HTMLElement): HTMLElement {
  const box = el('div', 'state');
  box.dataset.previewMissing = '';
  box.append(el('div', 'state-title', 'Откройте предпросмотр из админки'), el('div', 'state-sub', 'вкладка «Финал», кнопка «Посмотреть финал»'));
  root.append(box);
  return box;
}
