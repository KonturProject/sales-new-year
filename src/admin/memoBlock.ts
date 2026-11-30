import type { Employee } from '@/engine/staff';
import { GROUPS, type DateStr } from '@/engine/types';
import { errorText, h } from './dom';
import { readMemo, rowsFromText, type MemoReport } from './memoPlans';
import type { MemoPatch as StaffPatch } from './memoPlans';

const MONTH_NAME = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'];
const plan = (v: number | null) => (v === null ? '—' : String(v).replace('.', ','));

interface MemoDeps {
  staff: () => Employee[];
  start: () => DateStr;
  /** `setStaff` с этими правками, перечитать снимок, перерисовать вкладку; ответ сервера */
  write: (patches: StaffPatch[]) => Promise<{ added: number; updated: number }>;
}

/**
 * Блок «Планы из служебки» во вкладке «Сотрудники»: файл xlsx или таблица, вставленная из Excel → разбор `readMemo` →
 * что изменится → запись `setStaff`. Две кнопки: «планы и даты» (если в служебке не месяц игры — только после галочки)
 * и «только даты приёма» (даты не меняются от месяца к месяцу, их можно взять и из прошлой служебки).
 */
export function memoBlock(deps: MemoDeps): HTMLElement {
  let rows: unknown[][] | null = null;
  let planColumn: number | null | undefined;
  const report = h('div', { 'data-report': 'memo' });
  const alert = h('p', { role: 'alert', 'data-alert': 'memo' });

  const file = h('input', {
    type: 'file',
    accept: '.xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'data-file': 'memo',
    onchange: () => void choose(),
  });
  const text = h('textarea', { rows: 6, cols: 60, 'data-memo-text': true, 'aria-label': 'Таблица из служебки', placeholder: 'Выделите таблицу в Excel вместе с шапкой, скопируйте и вставьте сюда' });
  const parse = h('button', {
    type: 'button',
    'data-memo-parse': true,
    onclick: () => {
      const pasted = rowsFromText(text.value);
      if (!pasted.length) return fail('Вставьте таблицу из служебки');
      start(pasted);
    },
  }, 'Разобрать');

  function fail(why: string): void {
    report.replaceChildren();
    alert.textContent = why;
  }
  function start(next: unknown[][]): void {
    rows = next;
    planColumn = undefined;
    alert.textContent = '';
    paint();
  }
  async function choose(): Promise<void> {
    const f = file.files?.[0];
    if (!f) return;
    try {
      // библиотека xlsx — отдельным чанком, только когда выбран файл
      const { readGrid } = await import('@/import/xlsx');
      start(readGrid(await f.arrayBuffer()));
    } catch (e) {
      fail(e instanceof Error ? `Не тот файл или он повреждён: ${e.message}` : errorText(e));
    } finally {
      file.value = '';
    }
  }

  function paint(): void {
    if (!rows) return;
    const r = readMemo(rows, deps.staff(), { start: deps.start(), planColumn });
    if (!r.plans.length && !r.unknown.length && !r.ambiguous.length && !r.conflicts.length && !r.columns.length) {
      return fail('В таблице не нашлось ни одного сотрудника штата. Нужна служебка с ФИО и планом, шт.');
    }
    const month = MONTH_NAME[Number(deps.start().slice(5, 7)) - 1];
    const lines: string[] = [];
    lines.push(r.period ? `Период служебки: ${r.period}` : 'Период в служебке не найден — проверьте, что она на нужный месяц');
    const changed = r.patches.filter((p) => p.paymentPlan !== undefined).length;
    if (r.planColumn !== null) lines.push(`Нашли в штате: ${r.plans.length}; план изменится у ${changed}`);
    lines.push(`Даты приёма: заполним пустые — ${r.hireFilled}${r.hireDiffers ? `; в карточке другая у ${r.hireDiffers} — не трогаем` : ''}`);
    if (r.becomeExperienced) lines.push(`С датой приёма станут опытными с первого дня (прошло больше 4 недель): ${r.becomeExperienced}`);
    if (r.rookiesWithoutDate) lines.push(`Новичков без даты приёма останется: ${r.rookiesWithoutDate} — их уровень не меняется сам, дату поставьте в таблице выше`);
    if (r.vacancies) {
      const sum = r.vacancyPlans.reduce((a, v) => a + v.plan, 0);
      lines.push(r.vacancyPlans.length
        ? `Вакансий: ${r.vacancies}; с планом — ${r.vacancyPlans.length} (всего ${plan(sum)}): войдут в план группы строками «Вакансия СР…»${r.newVacancies ? `, новых строк в штате — ${r.newVacancies}` : ''}`
        : `Вакансий: ${r.vacancies}, все без плана`);
    }
    if (r.otherBranch) lines.push(`Строк другого филиала пропущено: ${r.otherBranch}`);

    const nodes: Node[] = [h('div', { role: 'status' }, ...lines.map((t) => h('p', {}, t)))];
    if (r.wrongMonth) nodes.push(h('p', { class: 'warn', 'data-memo-month': true }, `Это служебка не на ${month} — планы из неё не подойдут. Даты приёма записать можно.`));
    nodes.push(columnPicker(r));
    nodes.push(...lists(r));
    if (r.planColumn !== null) nodes.push(totals(r));
    if (r.plans.length) nodes.push(planTable(r));
    nodes.push(...buttons(r));
    report.replaceChildren(...nodes);
  }

  function columnPicker(r: MemoReport): Node {
    // найден по шапке «План, шт.» — выбирать нечего; выбор — когда шапки нет или столбец уже выбирали
    if (r.planColumn !== null && (planColumn === undefined || r.columns.length <= 1)) {
      const title = r.columns.find((c) => c.index === r.planColumn)?.title ?? `Столбец ${r.planColumn + 1}`;
      return h('p', {}, `Столбец плана: «${title}»`);
    }
    const select = h('select', {
      'data-memo-column': true,
      onchange: () => {
        planColumn = select.value === '' ? null : Number(select.value);
        paint();
      },
    }, h('option', { value: '', selected: r.planColumn === null }, '— выберите —'), ...r.columns.map((c) =>
      h('option', { value: String(c.index), selected: c.index === r.planColumn }, `«${c.title}»: ${c.samples.join('; ')}…`)));
    return h('label', {}, 'Столбец плана, шт. ', select);
  }

  function lists(r: MemoReport): Node[] {
    const out: Node[] = [];
    const block = (title: string, items: string[], attr: string, count = items.length) => {
      if (items.length) out.push(h('details', { [attr]: true }, h('summary', {}, `${title}: ${count}`), h('ul', {}, ...items.map((t) => h('li', {}, t)))));
    };
    block('Нет в штате — не записываем', r.unknown.map((u) => (u.hint ? `${u.text} — похоже на «${u.hint}»: если это он, поправьте план в таблице выше` : u.text)), 'data-memo-unknown');
    block('Совпадает с несколькими в штате — не записываем', r.ambiguous, 'data-memo-ambiguous');
    block('Два разных плана у одного человека — не записываем', r.conflicts, 'data-memo-conflicts');
    block('Нашли, но в столбце плана пусто', r.noPlan, 'data-memo-noplan');
    block('В служебке в другой группе — проверьте перевод', r.groupMoved.map((g) => `${g.name}: в служебке ${g.memo}, в штате ${g.staff}`), 'data-memo-moved');
    block('В штате, но нет в служебке — план 0: их план внутри итога группы',
      GROUPS.flatMap((g) => {
        const names = r.missing.filter((m) => m.group === g).map((m) => m.name);
        return names.length ? [`${g}: ${names.join('; ')}`] : [];
      }), 'data-memo-missing', r.missing.length);
    return out;
  }

  /** План групп: итог служебки и сколько выйдет у нас; расхождение — красным, с подсказкой где искать. */
  function totals(r: MemoReport): Node {
    const rows = GROUPS.filter((g) => r.groupTotals[g] !== undefined || r.ourTotals[g]).map((g) => {
      const memo = r.groupTotals[g];
      const ours = r.ourTotals[g];
      const same = memo === undefined || Math.abs(memo - ours) < 0.005;
      return h('tr', { class: same ? '' : 'changed', 'data-memo-total': g }, h('td', {}, g), h('td', {}, memo === undefined ? '—' : plan(memo)), h('td', {}, plan(ours)),
        h('td', {}, same ? 'сходится' : `не хватает ${plan(Math.round(((memo ?? 0) - ours) * 100) / 100)}: см. «Нет в штате»`));
    });
    return h('div', { class: 'table-wrap' }, h('table', { class: 'bulk', 'data-memo-totals': true },
      h('thead', {}, h('tr', {}, ...['Группа', 'План по служебке', 'Выйдет у нас', ''].map((t) => h('th', {}, t)))), h('tbody', {}, ...rows)));
  }

  function planTable(r: MemoReport): Node {
    const rowsOf = GROUPS.flatMap((g) => r.plans.filter((p) => p.group === g).map((p) =>
      h('tr', { class: p.plan !== p.was ? 'changed' : '' }, h('td', {}, g), h('td', {}, p.name), h('td', {}, plan(p.was)), h('td', {}, plan(p.plan)))));
    return h('details', { 'data-memo-plans': true }, h('summary', {}, `Планы по группам: ${r.plans.length}`),
      h('div', { class: 'table-wrap' }, h('table', { class: 'bulk' },
        h('thead', {}, h('tr', {}, ...['Группа', 'Сотрудник', 'Было', 'Станет'].map((t) => h('th', {}, t)))), h('tbody', {}, ...rowsOf))));
  }

  function buttons(r: MemoReport): Node[] {
    const dates = r.patches.filter((p) => p.hireDate !== undefined).map((p) => ({ name: p.name, hireDate: p.hireDate }));
    const sure = h('input', { type: 'checkbox', 'data-memo-sure': true, onchange: () => { all.disabled = !r.patches.length || (r.wrongMonth && !sure.checked); } });
    const all = h('button', { type: 'button', 'data-confirm': 'memo', disabled: !r.patches.length || r.wrongMonth, onclick: () => void run(r.patches, all, r.newVacancies) },
      `Записать планы и даты (${r.patches.length})`);
    const onlyDates = h('button', { type: 'button', 'data-confirm': 'memo-dates', disabled: !dates.length, onclick: () => void run(dates, onlyDates, 0) },
      `Записать только даты приёма (${dates.length})`);
    const out: Node[] = [];
    if (r.wrongMonth) out.push(h('label', {}, sure, ` Всё равно записать планы из этой служебки на ${MONTH_NAME[Number(deps.start().slice(5, 7)) - 1]}`));
    out.push(h('div', { class: 'toolbar' }, all, onlyDates));
    return out;
  }

  async function run(patches: StaffPatch[], button: HTMLButtonElement, newVacancies: number): Promise<void> {
    button.disabled = true;
    alert.textContent = '';
    try {
      const done = await deps.write(patches);
      rows = null;
      // планы пишутся только тем, кто уже в штате, под их ФИО: новый сотрудник здесь — ошибка разбора
      const extra = done.added > newVacancies ? ` Внимание: сервер добавил новых сотрудников — ${done.added - newVacancies}. Проверьте штат.` : '';
      const vac = Math.min(done.added, newVacancies);
      report.replaceChildren(h('div', { role: 'status' }, h('p', {}, `Записано: ${done.updated}${vac ? `; вакансий добавлено: ${vac}` : ''}.${extra}`)));
    } catch (e) {
      alert.textContent = errorText(e);
      button.disabled = false;
    }
  }

  return h(
    'section',
    { 'data-memo': true },
    h('h2', {}, 'Планы из служебки'),
    h('p', { class: 'muted' }, 'Файл служебки (xlsx) или таблица из неё, скопированная вместе с шапкой. Людей ищем в штате по ФИО, план — из столбца «План, шт.», пустые даты приёма — из «Дата приема». Новых сотрудников отсюда не добавляем: сначала штат, потом служебка.'),
    h('label', { class: 'file' }, file),
    h('details', {}, h('summary', {}, 'или вставьте таблицу'), text, h('div', {}, parse)),
    report,
    alert,
  );
}
