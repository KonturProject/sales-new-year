import type { Snapshot } from '@/data/api';
import type { Facts } from '@/data/facts';
import { itemByCode } from '@/engine/catalog';
import { groupRanking, heroesOfDay, topOverall, type RankRow } from '@/engine/ranking';
import { GROUPS, type GroupCode } from '@/engine/types';
import { GROUP_STYLE } from '@/square/layout';

export interface ScrollPage {
  kind: 'heroes' | 'top' | 'group' | 'named';
  title: string;
  group: GroupCode | null;
  /** не больше десяти, только с результатом (последних мест не показываем), полные ФИО */
  rows: (Pick<RankRow, 'place' | 'name' | 'group' | 'value'> & { unit: string })[];
}

const ROWS = 10;
const short = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}`;
const payments = (n: number) => {
  const d = n % 10;
  const dd = n % 100;
  return `${n} ${d === 1 && dd !== 11 ? 'оплата' : d >= 2 && d <= 4 && (dd < 12 || dd > 14) ? 'оплаты' : 'оплат'}`;
};

const KINDS = ['heroes', 'top', 'group', 'named'] as const;

/**
 * «Игрушки в честь…» (волна 2а): именные игрушки, новые первыми — полное ФИО (уволенные тоже: имя на игрушке остаётся)
 * и название игрушки. Записки к ним показывает облёт ёлки.
 */
function namedRows(s: Snapshot): ScrollPage['rows'] {
  const names = new Map(s.staff.map((e) => [e.id, e.name]));
  return s.purchases
    .filter((p) => p.shop === 'tree' && p.employeeId && p.cancelledAt === null && names.has(p.employeeId))
    .sort((a, b) => b.id - a.id)
    .slice(0, ROWS)
    .map((p, i) => ({ place: i + 1, name: names.get(p.employeeId!)!, group: p.group, value: 0, unit: itemByCode(p.item)?.name ?? '' }));
}

/** Страница свитка `n` по кругу: герои дня, топ-10 декабря, группа (группы по очереди, все шесть), «Игрушки в честь…». */
export function scrollPage(n: number, s: Snapshot, facts: Facts): ScrollPage {
  const kind = KINDS[n % KINDS.length]!;
  if (kind === 'named') {
    const rows = namedRows(s);
    // именных игрушек нет — вместо страницы следующая по кругу
    return rows.length ? { kind, group: null, title: 'Игрушки в честь…', rows } : scrollPage(n + 1, s, facts);
  }
  const today = s.serverNow.slice(0, 10);
  const start = facts.rank.cfg.startDate;
  const row = (r: RankRow, unit: string) => ({ place: r.place, name: r.name, group: r.group, value: r.value, unit });
  if (kind === 'heroes') {
    const day = s.funnelThrough;
    return {
      kind, group: null, title: day ? `Герои дня · ${short(day)}` : 'Герои дня',
      rows: day ? heroesOfDay(day, facts.rank, ROWS).map((r) => row(r, `${r.value} %`)) : [],
    };
  }
  if (kind === 'top') {
    return { kind, group: null, title: 'Топ-10 декабря', rows: topOverall(start, today, facts.rank, ROWS).map((r) => row(r, payments(r.value))) };
  }
  const g = GROUPS[Math.floor(n / KINDS.length) % GROUPS.length]!;
  return {
    kind, group: g, title: `${g} · ${GROUP_STYLE[g].name}`,
    rows: groupRanking(g, start, today, facts.rank).filter((r) => r.value > 0).slice(0, ROWS).map((r) => row(r, payments(r.value))),
  };
}

/** Свиток у нижнего края: выезжает на 15 с, две колонки по пять строк. */
export function createScroll(root: HTMLElement): { show(p: ScrollPage): void; hide(): void; readonly open: boolean } {
  const box = document.createElement('div');
  box.className = 'scroll';
  box.hidden = true;
  root.append(box);
  return {
    show(p) {
      const title = Object.assign(document.createElement('div'), { className: 'scroll-title', textContent: p.title });
      const list = document.createElement('ol');
      list.className = 'scroll-list';
      for (const r of p.rows) {
        const li = document.createElement('li');
        li.style.setProperty('--c', GROUP_STYLE[r.group].color);
        li.append(
          Object.assign(document.createElement('b'), { textContent: String(r.place) }),
          Object.assign(document.createElement('span'), { className: 'who', textContent: r.name }),
          Object.assign(document.createElement('span'), { className: 'val', textContent: r.unit }),
        );
        list.append(li);
      }
      if (!p.rows.length) list.append(Object.assign(document.createElement('li'), { className: 'empty', textContent: 'данные появятся после загрузки' }));
      box.replaceChildren(title, list);
      box.hidden = false;
      box.classList.remove('out');
      void box.offsetWidth;
      box.classList.add('in');
    },
    hide() {
      box.classList.remove('in');
      box.classList.add('out');
      // спрятанный свиток не держит строки в DOM: за день узлов не прибавляется
      setTimeout(() => { if (box.classList.contains('out')) { box.hidden = true; box.replaceChildren(); } }, 600);
    },
    get open() { return !box.hidden && box.classList.contains('in'); },
  };
}
