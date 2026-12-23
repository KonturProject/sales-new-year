import type { AdminCtx } from './ctx';
import { errorText, h } from './dom';
import { DIRECTOR_LOOK_TITLE, DIRECTOR_TEXT_DEFAULT, DIRECTOR_TEXT_MAX, directorError, directorOf, planHint, type DirectorSaid } from '@/square/finale/director';
import type { Look } from '@/square/finale/looks';

export interface DirectorBlock {
  el: HTMLElement;
  /** что в полях сейчас (может быть не сохранено) — для «Репетиции финала» */
  draft(): DirectorSaid;
  /** процент плана филиала по дате «Считать по»; `null` — даты нет или она с ошибкой */
  percent(p: number | null): void;
}

/**
 * Вкладка «Финал», поздравление генерального директора (спека 16): фраза в облачке, наряд и подсказка, если фраза
 * говорит о выполнении плана, а план филиала меньше 100 %. Один блок на вкладку: черновик не теряется при перерисовке.
 */
export function directorBlock(ctx: AdminCtx, saved: { text?: string; look?: number } | null | undefined, onSaved: () => Promise<void>): DirectorBlock {
  let look: Look = directorOf(saved).look;
  let percent: number | null = null;
  const text = h('textarea', { rows: 3, cols: 60, 'data-director-text': true, 'aria-label': 'Фраза генерального директора', placeholder: DIRECTOR_TEXT_DEFAULT, oninput: () => check() });
  text.value = saved?.text ?? '';
  const count = h('span', { class: 'muted' });
  const hint = h('p', { class: 'warn plan-hint', 'data-director-hint': true });
  const alert = h('p', { role: 'alert', 'data-alert': 'director' });
  const status = h('p', { role: 'status', 'data-status': 'director' });
  const save = h('button', { type: 'button', 'data-director-save': true, onclick: () => void send() }, 'Сохранить поздравление');

  function check(): void {
    const error = directorError(text.value);
    alert.textContent = error ?? '';
    status.textContent = '';
    save.disabled = error !== null;
    count.textContent = `${text.value.trim().length} из ${DIRECTOR_TEXT_MAX}`;
    hint.textContent = (percent === null ? null : planHint(text.value, percent)) ?? '';
  }
  async function send(): Promise<void> {
    status.textContent = '';
    alert.textContent = '';
    try {
      await ctx.session.call('setFinaleDirector', { text: text.value, look });
      await onSaved();
      status.textContent = 'Поздравление сохранено — экраны покажут его перед салютом';
    } catch (e) {
      alert.textContent = errorText(e);
    }
  }
  const choices = h('fieldset', { class: 'look-role' }, h('legend', {}, 'Наряд'),
    ...([1, 2] as const).map((n) => h('label', { class: 'look-option' },
      h('input', { type: 'radio', name: 'director-look', value: String(n), checked: look === n, 'data-director-look': String(n), onchange: () => { look = n; status.textContent = ''; } }),
      h('span', { class: 'look-pic director-pic', style: `background-image: url(assets/finale/director-${n}-wave.webp)` }),
      h('span', {}, DIRECTOR_LOOK_TITLE[n]))));
  check();
  return {
    el: h('section', { class: 'panel', 'data-director': true },
      h('h2', {}, 'Поздравление генерального директора'),
      h('p', { class: 'muted' }, 'Появляется снизу экрана перед салютом, фраза — в облачке. Пусто — фраза из подсказки. «Репетиция финала» показывает поля, даже несохранённые.'),
      text, h('div', {}, count), hint,
      h('div', { class: 'looks' }, choices),
      h('div', { class: 'buttons' }, save),
      alert, status),
    draft: () => directorOf({ text: text.value, look }),
    percent(p) { percent = p; const said = status.textContent; check(); status.textContent = said; },
  };
}
