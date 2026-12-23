import type { Snapshot } from '@/data/api';
import { finaleOf } from '@/data/finale';
import type { AdminCtx } from './ctx';
import { directorBlock } from './directorBlock';
import { ask, errorText, h, hhmm } from './dom';
import { cutoffDefault, cutoffError, finaleLines } from './finale';
import { FINALE_TEXT_DEFAULT, FINALE_TEXT_MAX, finalePhrase, phraseError } from '@/square/finale/phrase';
import { FINALE_ROLES, lookOf, ROLE_TITLE, type FinaleLook } from '@/square/finale/looks';
import { PREVIEW_KEY, type PreviewData } from '@/square/finale/preview';

const short = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}`;

/**
 * Вкладка «Финал»: «Считать по», предпросмотр списком, фраза, поздравление генерального директора, образы троих людей, «Репетиция финала» (церемония в
 * отдельном окне, ТВ не видят), провести (перечитать и спросить дважды) и отменить.
 */
export async function finaleTab(ctx: AdminCtx): Promise<HTMLElement> {
  let snap: Snapshot = await ctx.snapshot();
  const root = h('div', {});
  const alert = h('p', { role: 'alert', 'data-alert': 'finale' });
  const status = h('p', { role: 'status', 'data-status': 'finale' });
  const preview = h('div', { class: 'preview', 'data-finale-preview': true });
  const lines = (cutoff: string) => finaleLines(snap, finaleOf(snap, cutoff));
  const showLines = (list: string[]) => preview.replaceChildren(...list.map((l) => h('p', {}, l)));

  // фраза и окно предпросмотра — одни на вкладку: черновик фразы не теряется при перерисовке
  const phrase = h('textarea', { rows: 3, cols: 60, 'data-finale-text': true, 'aria-label': 'Фраза в конце церемонии', placeholder: FINALE_TEXT_DEFAULT, oninput: () => checkPhrase() });
  phrase.value = snap.finaleText ?? '';
  const phraseCount = h('span', { class: 'muted' });
  const phraseAlert = h('p', { role: 'alert', 'data-alert': 'finale-text' });
  const phraseStatus = h('p', { role: 'status', 'data-status': 'finale-text' });
  const phraseSave = h('button', { type: 'button', 'data-finale-text-save': true, onclick: () => void savePhrase() }, 'Сохранить фразу');
  function checkPhrase(): void {
    const error = phraseError(phrase.value);
    phraseAlert.textContent = error ?? '';
    phraseStatus.textContent = '';
    phraseSave.disabled = error !== null;
    phraseCount.textContent = `${phrase.value.trim().length} из ${FINALE_TEXT_MAX}`;
  }
  async function savePhrase(): Promise<void> {
    phraseStatus.textContent = '';
    try {
      await ctx.session.call('setFinaleText', { text: phrase.value });
      snap = await ctx.snapshot();
      phraseStatus.textContent = 'Фраза сохранена — экраны покажут её в конце церемонии';
    } catch (e) {
      phraseAlert.textContent = errorText(e);
    }
  }
  checkPhrase();

  // образы троих (спека 14.11): по два наряда, выбор в полях; «Репетиция финала» берёт выбор из полей, даже несохранённый
  let look: FinaleLook = lookOf(snap.finaleLook);
  const lookAlert = h('p', { role: 'alert', 'data-alert': 'finale-look' });
  const lookStatus = h('p', { role: 'status', 'data-status': 'finale-look' });
  const lookChoices = FINALE_ROLES.map((role) => h('fieldset', { class: 'look-role', 'data-finale-look-role': role },
    h('legend', {}, ROLE_TITLE[role]),
    ...([1, 2] as const).map((n) => h('label', { class: 'look-option' },
      h('input', {
        type: 'radio', name: `finale-look-${role}`, value: String(n), checked: look[role] === n, 'data-finale-look': `${role}-${n}`,
        onchange: () => { look = { ...look, [role]: n }; lookStatus.textContent = ''; lookAlert.textContent = ''; },
      }),
      h('span', { class: 'look-pic', style: `background-image: url(assets/finale/people-${role}-${n}.webp)` }),
      h('span', {}, `Образ ${n}`)))));
  const lookSave = h('button', { type: 'button', 'data-finale-look-save': true, onclick: () => void saveLook() }, 'Сохранить образы');
  async function saveLook(): Promise<void> {
    lookStatus.textContent = '';
    lookAlert.textContent = '';
    try {
      await ctx.session.call('setFinaleLook', { look });
      snap = await ctx.snapshot();
      lookStatus.textContent = 'Образы сохранены — экраны переоденут людей при следующем обновлении';
    } catch (e) {
      lookAlert.textContent = errorText(e);
    }
  }
  const lookBlock = () => h('section', { class: 'panel' },
    h('h2', {}, 'Образы людей в финале'),
    h('p', { class: 'muted' }, 'Для каждого — один из двух новогодних нарядов. «Репетиция финала» показывает выбранные, даже несохранённые.'),
    h('div', { class: 'looks' }, ...lookChoices),
    h('div', { class: 'buttons' }, lookSave),
    lookAlert, lookStatus);

  const director = directorBlock(ctx, snap.finaleDirector, async () => { snap = await ctx.snapshot(); });

  /** Церемония в отдельном окне: сегодняшние данные, дата «Считать по», черновики фраз и образы. ТВ ничего не видят. */
  function openPreview(cutoff: string): void {
    const data: PreviewData = { snapshot: snap, cutoff, phrase: finalePhrase(phrase.value), look, director: director.draft() };
    (window as unknown as Record<string, unknown>)[PREVIEW_KEY] = data;
    window.open('index.html?preview=finale', 'finale-preview');
  }
  const phraseBlock = () => h('section', { class: 'panel' },
    h('h2', {}, 'Фраза в конце церемонии'),
    h('p', { class: 'muted' }, 'Табличкой слева сверху над праздником, до семи строк. Пусто — фраза из подсказки. Можно править и после финала.'),
    phrase, h('div', {}, phraseCount),
    h('div', { class: 'buttons' }, phraseSave),
    phraseAlert, phraseStatus);

  async function reload(): Promise<void> {
    snap = await ctx.snapshot();
    paint();
  }

  function paint(): void {
    alert.textContent = '';
    if (snap.finale) {
      const { cutoff, at } = snap.finale;
      showLines(lines(cutoff));
      director.percent(finaleOf(snap, cutoff).branch.percent);
      root.replaceChildren(h('section', { class: 'panel' },
        h('h2', {}, `Финал проведён: по ${short(cutoff)}, ${short(at)} в ${hhmm(at)}`),
        preview,
        h('div', { class: 'buttons' },
          h('button', { type: 'button', 'data-finale-preview-open': true, title: 'Вся церемония и праздник в отдельном окне; экраны ТВ её не видят', onclick: () => openPreview(cutoff) }, 'Репетиция финала'),
          h('button', { type: 'button', 'data-finale-replay': true, onclick: () => void replay() }, 'Повторить церемонию на экранах'),
          h('button', { type: 'button', class: 'danger', 'data-finale-clear': true, onclick: () => void clear() }, 'Отменить финал…')),
        alert, status), phraseBlock(), director.el, lookBlock());
      return;
    }
    const date = h('input', { type: 'date', 'data-finale-cutoff': true, value: cutoffDefault(snap) ?? '', oninput: () => update() });
    let shown: string[] = [];
    const update = () => {
      const error = cutoffError(snap, date.value);
      shown = error ? [] : lines(date.value);
      director.percent(error ? null : finaleOf(snap, date.value).branch.percent);
      if (error) preview.replaceChildren(h('p', { role: 'alert' }, error));
      else showLines(shown);
      run.disabled = error !== null;
      look.disabled = error !== null;
    };
    const look = h('button', { type: 'button', 'data-finale-preview-open': true, title: 'Вся церемония и праздник в отдельном окне на сегодняшних данных; экраны ТВ её не видят', onclick: () => openPreview(date.value) }, 'Репетиция финала');
    const run = h('button', {
      type: 'button',
      class: 'primary',
      'data-finale-run': true,
      onclick: async () => {
        alert.textContent = '';
        status.textContent = '';
        const cutoff = date.value;
        // перечитать: с открытия вкладки могли загрузить оплаты или купить игрушку
        try {
          snap = await ctx.snapshot();
        } catch (e) {
          alert.textContent = errorText(e);
          return;
        }
        const error = cutoffError(snap, cutoff);
        const fresh = error ? [] : lines(cutoff);
        if (error || fresh.join('\n') !== shown.join('\n')) {
          update();
          alert.textContent = error ?? 'Данные обновились — проверьте предпросмотр и нажмите ещё раз';
          return;
        }
        if (!(await ask(`Провести финал по ${short(cutoff)}? ${fresh[0]}. Экраны покажут церемонию, лавка закроется.`, 'Провести'))) return;
        if (!(await ask('Точно? Церемонию увидят все экраны сразу. Отменить финал можно, но показ уже случится.', 'Да, провести финал'))) return;
        try {
          await ctx.session.call('setFinale', { cutoff });
          await reload();
          status.textContent = 'Финал проведён';
        } catch (e) {
          alert.textContent = errorText(e);
        }
      },
    }, 'Провести финал…');
    update();
    root.replaceChildren(h('section', { class: 'panel' },
      h('h2', {}, 'Финал'),
      h('p', { class: 'muted' }, 'Звезду надевает группа с лучшим процентом плана оплат по дату «Считать по». Дата — не позже последней загрузки оплат из файла (оплаты за 29.12 приходят утром 30.12).'),
      h('label', {}, 'Считать по ', date),
      preview,
      h('div', { class: 'buttons' }, look, run),
      alert, status), phraseBlock(), director.el, lookBlock());
  }

  async function replay(): Promise<void> {
    try {
      await ctx.session.call('screenCommand', { kind: 'finale' });
      status.textContent = 'Церемония отправлена на экраны';
    } catch (e) {
      alert.textContent = errorText(e);
    }
  }

  async function clear(): Promise<void> {
    if (!(await ask('Отменить финал? Игра вернётся: лавка откроется, экраны уберут финальную картину.', 'Отменить финал'))) return;
    try {
      await ctx.session.call('clearFinale');
      await reload();
      status.textContent = 'Финал отменён, игра идёт';
    } catch (e) {
      alert.textContent = errorText(e);
    }
  }

  paint();
  return root;
}
