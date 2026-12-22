/**
 * Малыши групп в финале (спека 15.2): по одному на сотрудника; сколько их, где стоят, как бегут, чем заняты в праздник.
 * Чистые функции и простые данные: без Phaser, часов и случайности (`rnd` — снаружи). Рисует их `src/square/Kids.ts`.
 */
import { groupOn, isPresent, isVacancy, type Employee } from '@/engine/staff';
import { GROUPS, type DateStr, type GroupCode } from '@/engine/types';
import { DOOR_LEAF, freeGround, K, P, TREE, type Pt } from '../layout';
import { finalSpots } from './picture';

/** Больше малышей на группу не выпускаем: на площади им не хватит места. */
export const KID_MAX = 16;
/** Кадры листа малыша: ряд 1 — бег, ряд 2 — стоит, радуется, машет, замах снежком. */
export const KID_POSE = { run: [0, 1, 2, 3], stand: 4, joy: 5, wave: 6, throw: 7 } as const;

/** Сколько человек в группах на дату: принятые, не уволенные, с учётом перевода; отпуск и больничный — в команде, вакансия — нет. */
export function headcount(staff: readonly Employee[], date: DateStr): Record<GroupCode, number> {
  const out = Object.fromEntries(GROUPS.map((g) => [g, 0])) as Record<GroupCode, number>;
  for (const e of staff) if (!isVacancy(e) && isPresent(e, date, [])) out[groupOn(e, date)]++;
  for (const g of GROUPS) out[g] = Math.min(KID_MAX, out[g]);
  return out;
}

/**
 * Где малышам можно быть (кадр макета): брусчатка по бокам ёлки — не под ветками, не в заборчике, не на крыше СР6 и не на
 * скамейке (`freeGround`); выше ряда людей и строки авторов.
 */
const AREA = { x0: 380, x1: 1292, y0: 436, y1: 690 } as const;
/** Половина ширины ёлки у веток (выше `BRANCH_Y`) и у заборчика. */
const CLEAR = { branches: 200, fence: 158 } as const;
const BRANCH_Y = 530;
export function inKidArea(p: Pt): boolean {
  const x = p.x / K;
  const y = p.y / K;
  if (x < AREA.x0 || x > AREA.x1 || y < AREA.y0 || y > AREA.y1) return false;
  return Math.abs(x - TREE.cx) >= (y < BRANCH_Y ? CLEAR.branches : CLEAR.fence) && freeGround(p);
}

const LEFT: readonly GroupCode[] = ['СР1', 'СР2', 'СР6'];
/** Ниже — головы людей в ряду и линии поклона. */
const STAND_Y = 648;
/** Рубильник гирлянд и дорога Гринча к нему — справа у заборчика: там не стоят. */
const LEVER_X = 1052;

/** Место не закрывает маскота на его месте и на шаг вперёд (овал «лучшего») и само им не закрыто. */
function clearOfMascots(x: number, y: number, mascots: readonly Pt[]): boolean {
  return mascots.every((m) => Math.abs(x - m.x / K) >= 38 || y <= m.y / K - 110 || y >= m.y / K + 56);
}

/**
 * Места одной стороны вразброс, как стоит толпа: точки не ближе `gap` друг к другу (кадр макета). Генератор свой и с
 * постоянным началом — у всех ТВ и после каждой перезагрузки места одни и те же.
 */
function scatter(left: boolean, gap: number, mascots: readonly Pt[]): Pt[] {
  let seed = left ? 2026 : 1231;
  const rnd = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
  const out: Pt[] = [];
  const x0 = left ? AREA.x0 : LEVER_X;
  const x1 = left ? TREE.cx - CLEAR.fence : AREA.x1;
  for (let i = 0; i < 1500; i++) {
    const x = x0 + rnd() * (x1 - x0);
    const y = AREA.y0 + rnd() * (STAND_Y - AREA.y0);
    const p = P(x, y);
    if (!inKidArea(p) || !clearOfMascots(x, y, mascots) || out.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < gap * K)) continue;
    out.push(p);
  }
  return out;
}

/**
 * Места малышей: каждая группа — рядом со своим маскотом, на своей стороне площади. Просторно, пока хватает места;
 * людей больше — стоят теснее. Группы стороны берут по месту по очереди, самое близкое к своему маскоту.
 */
export function kidSpots(count: Record<GroupCode, number>): Record<GroupCode, Pt[]> {
  const mascots = finalSpots().mascots;
  const out = Object.fromEntries(GROUPS.map((g) => [g, [] as Pt[]])) as Record<GroupCode, Pt[]>;
  for (const left of [true, false]) {
    const side = GROUPS.filter((g) => LEFT.includes(g) === left);
    const need = side.reduce((s, g) => s + count[g], 0);
    let gap = 38;
    let free = scatter(left, gap, Object.values(mascots));
    while (free.length < need && gap > 14) free = scatter(left, --gap, Object.values(mascots));
    while (free.length && side.some((g) => out[g].length < count[g])) {
      for (const g of side) {
        if (out[g].length >= count[g] || !free.length) continue;
        const m = mascots[g];
        let best = 0;
        for (let i = 1; i < free.length; i++) if (Math.hypot(free[i]!.x - m.x, free[i]!.y - m.y) < Math.hypot(free[best]!.x - m.x, free[best]!.y - m.y)) best = i;
        out[g].push(...free.splice(best, 1));
      }
    }
  }
  return out;
}

/** Дорожка от крыльца до брусчатки (кадр макета): мимо сугробов, скамеек и фонарей. */
const WAY: Record<GroupCode, readonly (readonly [number, number])[]> = {
  СР1: [[345, 308], [440, 372]],
  СР2: [[262, 508], [368, 528]],
  СР3: [[1158, 282], [1112, 372]],
  СР5: [[1440, 446], [1316, 480]],
  СР6: [[318, 880], [470, 893], [610, 890], [712, 822]],
  СР9: [[1482, 742], [1330, 712], [1240, 668]],
};
export function kidPath(g: GroupCode, spot: Pt): Pt[] {
  const d = DOOR_LEAF[g];
  return [P(d.x + d.w / 2, d.y + d.h), ...WAY[g].map(([x, y]) => P(x, y)), { ...spot }];
}

export interface Kid {
  group: GroupCode;
  /** его место на площади */
  home: Pt;
  x: number;
  y: number;
  lift: number;
  /** из двери выходит маленьким (она вдалеке), за первые шаги дорастает до 1 */
  size: number;
  dir: 1 | -1;
  pose: number;
  /** вышел из домика (иначе его не видно) */
  out: boolean;
  path: Pt[];
  speed: number;
  delay: number;
  /** пройдено с начала пути: от него кадр бега */
  run: number;
  /** чем занят на месте: болеет (прыжки) или держит позу `pose` */
  act: { wait: number; left: number; t: number; pose?: number } | null;
}

export function makeKids(count: Record<GroupCode, number>): Kid[] {
  const spots = kidSpots(count);
  return GROUPS.flatMap((group) => spots[group].map((home): Kid => ({
    group, home, x: home.x, y: home.y, lift: 0, size: 1, dir: home.x < TREE.cx * K ? 1 : -1,
    pose: KID_POSE.stand, out: false, path: [], speed: 0, delay: 0, run: 0, act: null,
  })));
}

/** Стоит, лицом к ёлке. */
function rest(k: Kid): void {
  k.pose = KID_POSE.stand;
  k.lift = 0;
  k.size = 1;
  k.dir = k.x < TREE.cx * K ? 1 : -1;
}

/** Побежать по точкам через `delay` мс; ещё не вышел — появляется в первой точке (порог двери). */
export function sendKid(k: Kid, path: readonly Pt[], speed: number, delay: number): void {
  k.path = [...path];
  k.speed = speed;
  k.delay = delay;
  k.run = 0;
  k.act = null;
}

export function placeKid(k: Kid): void {
  k.path = [];
  k.delay = 0;
  k.act = null;
  k.out = true;
  k.x = k.home.x;
  k.y = k.home.y;
  rest(k);
}

/** Болеть за своих `ms`: прыжки, каждый третий такт машет. Бегущий — сначала добежит. */
export function cheerKid(k: Kid, ms: number, wait: number): void {
  if (k.out) k.act = { wait, left: ms, t: 0 };
}

/** Держать позу `ms` (замах снежком, машет). */
export function poseKid(k: Kid, pose: number, ms: number): void {
  if (k.out) k.act = { wait: 0, left: ms, t: 0, pose };
}

/** Сразу стоять спокойно (салют: смотрят в небо). Бегущий добегает. */
export function stillKid(k: Kid): void {
  k.act = null;
  if (!k.path.length) rest(k);
}

/** Один такт прыжка, высота, шаг бега (мир). */
const HOP_MS = 420;
const HOP_H = 26;
const STRIDE = 26;
const GROW = 170;

/** Прошло `dt` мс. Верно — на экране что-то изменилось. */
export function stepKid(k: Kid, dt: number): boolean {
  if (k.path.length) {
    if (k.delay > 0) {
      k.delay -= dt;
      if (k.delay > 0) return false;
      dt = -k.delay;
      k.delay = 0;
    }
    if (!k.out) {
      k.out = true;
      const p = k.path.shift()!;
      k.x = p.x;
      k.y = p.y;
      k.size = k.path.length ? 0.6 : 1;
    }
    let way = (k.speed * dt) / 1000;
    while (k.path.length && way > 0) {
      const to = k.path[0]!;
      const d = Math.hypot(to.x - k.x, to.y - k.y);
      if (Math.abs(to.x - k.x) > 6) k.dir = to.x > k.x ? 1 : -1;
      const go = Math.min(d, way);
      if (d > 0) { k.x += ((to.x - k.x) / d) * go; k.y += ((to.y - k.y) / d) * go; }
      k.run += go;
      way -= go;
      if (go >= d) { k.x = to.x; k.y = to.y; k.path.shift(); }
    }
    if (!k.path.length) { rest(k); return true; }
    if (k.size < 1) k.size = Math.min(1, 0.6 + (k.run / GROW) * 0.4);
    k.pose = KID_POSE.run[Math.floor(k.run / STRIDE) % KID_POSE.run.length]!;
    k.lift = Math.abs(Math.sin((k.run / (STRIDE * 2)) * Math.PI)) * 9;
    return true;
  }
  const a = k.act;
  if (!a) return false;
  if (a.wait > 0) { a.wait -= dt; return false; }
  a.t += dt;
  if (a.t >= a.left) { k.act = null; rest(k); return true; }
  if (a.pose !== undefined) { k.pose = a.pose; k.lift = 0; return true; }
  const beat = Math.floor(a.t / HOP_MS);
  const wave = beat % 3 === 2;
  k.pose = wave ? KID_POSE.wave : KID_POSE.joy;
  k.lift = wave ? 0 : Math.sin(((a.t % HOP_MS) / HOP_MS) * Math.PI) * HOP_H;
  return true;
}

export type Deed =
  | { kind: 'train'; kids: number[] }
  | { kind: 'snowball'; a: number; b: number }
  | { kind: 'roam'; kid: number; to: Pt };

const pick = <T>(rnd: () => number, list: readonly T[]): T => list[Math.min(list.length - 1, Math.floor(rnd() * list.length))]!;
/** Дальше снежок не долетит. */
const THROW = 260 * K;

/** Куда перебежать: из нескольких случайных точек своей стороны — та, где просторнее. */
function roamTo(rnd: () => number, k: Kid, kids: readonly Kid[]): Pt {
  const left = k.x < TREE.cx * K;
  let best: Pt = k.home;
  let room = -1;
  for (let i = 0; i < 8; i++) {
    const p = P((left ? AREA.x0 : TREE.cx) + rnd() * (left ? TREE.cx - AREA.x0 : AREA.x1 - TREE.cx), AREA.y0 + rnd() * (AREA.y1 - AREA.y0));
    if (!inKidArea(p)) continue;
    let near = Infinity;
    for (const o of kids) if (o !== k) near = Math.min(near, Math.hypot(o.x - p.x, o.y - p.y));
    if (near > room) { room = near; best = p; }
  }
  return best;
}

/** Праздник: чем заняться свободным малышам. Паровозик своей группы, снежок в соседа или перебежка; свободных нет — `null`. */
export function nextDeed(rnd: () => number, kids: readonly Kid[]): Deed | null {
  const free = kids.flatMap((k, i) => (k.out && !k.path.length && !k.act ? [i] : []));
  if (!free.length) return null;
  const a = pick(rnd, free);
  const roll = rnd();
  if (roll < 0.15) {
    const own = free.filter((i) => kids[i]!.group === kids[a]!.group);
    if (own.length >= 3) return { kind: 'train', kids: own.slice(0, 3 + Math.floor(rnd() * 3)) };
  }
  if (roll < 0.5) {
    const near = free.filter((i) => i !== a && Math.hypot(kids[i]!.x - kids[a]!.x, kids[i]!.y - kids[a]!.y) <= THROW);
    if (near.length) return { kind: 'snowball', a, b: pick(rnd, near) };
  }
  return { kind: 'roam', kid: a, to: roamTo(rnd, kids[a]!, kids) };
}
