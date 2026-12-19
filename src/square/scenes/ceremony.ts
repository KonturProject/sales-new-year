import * as Phaser from 'phaser';
import { finaleOf } from '@/data/finale';
import type { Facts } from '@/data/facts';
import type { FinaleResult } from '@/engine/finale';
import { GROUPS, type GroupCode } from '@/engine/types';
import { GRINCH_POSE, POSE } from '../art';
import { SKY } from '../daytime';
import { finalePhrase } from '../finale/phrase';
import { finalSpots, PEOPLE, type PersonId } from '../finale/picture';
import { bestLine, branchLine, ceremonyPlan, GRINCH_LINE, starLines, type Act, type ActId, type CeremonyPlan } from '../finale/plan';
import { salvoPlan } from '../finale/salute';
import { DEPTH, GROUP_STYLE, H, K, P, pts, SHOP, TO_HOME, TREE, W, type Pt } from '../layout';
import type { Mascot } from '../Mascot';
import { hasFrame, TEX } from '../textures';
import { say, tween, wait, type SceneKit } from './kit';

const GRINCH: GroupCode = 'СР3';
/** Скорость шага маскотов и людей в церемонии (px мира в секунду). */
const RUN = 470;
const WALK = 300;
/** Кадр финальной картины: ёлка и четверо, чуть ближе общего плана. */
export const PICTURE_CAM = { x: TREE.cx * K, y: 560 * K, zoom: 1.15 } as const;

/** Гирлянды всех ярусов для волны и картины: по победителям недели, без победителей — во всех цветах групп. */
export function allGarlands(facts: Facts): { tier: number; winners: GroupCode[] }[] {
  return facts.weeks.map((w) => ({ tier: w.n, winners: w.winners.length ? [...w.winners] : [...GROUPS] }));
}

/** Маскот — к своему месту полукруга: из дома по дорожке к ёлке, иначе — напрямую; встаёт лицом к середине. */
async function toSpot(m: Mascot, spot: Pt, delayMs = 0): Promise<void> {
  const t = m.own();
  if (delayMs) await wait(m.sprite.scene, delayMs);
  const path = m.atHome ? [...pts(TO_HOME[m.group]).reverse(), spot] : [spot];
  await m.go(path, RUN, t);
  if (!m.owns(t)) return;
  m.idle();
  m.face(spot.x < TREE.cx * K ? 1 : -1);
}

const hopAll = (kit: SceneKit, groups: readonly GroupCode[], height = 50, times = 2) =>
  Promise.all(groups.map((g) => {
    const m = kit.mascots[g];
    const t = m.own();
    m.pose(POSE.joy);
    return m.hop(height, t, times).then(() => { if (m.owns(t)) { m.pose(POSE.stand); } });
  }));

/** Золотой овал на земле под выделенным (правило проекта: на персонажах свечения нет, только овал). */
function oval(scene: Phaser.Scene, p: Pt): Phaser.GameObjects.Ellipse {
  const e = scene.add.ellipse(p.x, p.y + 2, 190, 56, 0xffd36a, 0.55).setDepth(DEPTH.pool + 0.5);
  scene.tweens.add({ targets: e, alpha: 0.3, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
  return e;
}

type ActFn = (kit: SceneKit, plan: CeremonyPlan, act: Act, ctx: Ctx) => Promise<void>;
interface Ctx { spots: ReturnType<typeof finalSpots>; facts: Facts; phrase: string; result: FinaleResult }

/** 1. Ночь: небо темнеет, маскоты выходят к ёлке полукругом. */
const night: ActFn = async (kit, _plan, _act, { spots }) => {
  const { weather, rig, ceremony } = kit;
  weather.setSky(SKY.ночь);
  rig.wide(2);
  ceremony.title('Итоги декабря');
  await Promise.all(GROUPS.map((g, i) => toSpot(kit.mascots[g], spots.mascots[g], i * 250)));
};

/** 2. Итог филиала. */
const branch: ActFn = async (kit, _plan, act, { result }) => {
  const { scene, ceremony } = kit;
  ceremony.panel(branchLine(result.branch));
  await wait(scene, 1200);
  await hopAll(kit, GROUPS);
  await wait(scene, Math.max(0, act.ms - 4200));
  ceremony.panel(null);
  ceremony.title(null);
};

/** 3. Лучшие в группах — по кругу: шаг вперёд, овал, плашка. */
const best: ActFn = async (kit, plan, _act, { spots }) => {
  const { scene, rig, ceremony } = kit;
  ceremony.title('Лучшие в группах');
  await wait(scene, 2500);
  ceremony.title(null);
  for (const b of plan.best) {
    const m = kit.mascots[b.group];
    const spot = spots.mascots[b.group];
    const front = { x: spot.x, y: spot.y + 50 };
    rig.look(spot.x, spot.y - 220, 1.55, 2.4);
    const t = m.own();
    await m.go([front], RUN, t);
    const o = oval(scene, front);
    m.pose(POSE.joy);
    ceremony.plate(bestLine(b.group, b.names, b.value));
    void m.hop(44, t, 2);
    await wait(scene, 3900);
    ceremony.plate(null);
    o.destroy();
    if (m.owns(t)) { await m.go([spot], RUN, t); m.idle(); m.face(spot.x < TREE.cx * K ? 1 : -1); }
  }
  await wait(scene, 1500);
  rig.wide(2);
};

/** 4. Гринч приносит мешок: украденное — обратно на ёлку (иначе конфетти), крутит ручку — гирлянда последней недели. */
const grinch: ActFn = async (kit, plan, _act, { spots }) => {
  const { scene, rig, tree, weather, sky } = kit;
  const g = kit.mascots[GRINCH];
  const t = g.own();
  const stand = tree.leverStand;
  rig.look(stand.x - 160, stand.y - 260, 1.35, 2);
  await g.go([stand], RUN * 0.8, t, [GRINCH_POSE.sack]);
  if (!g.owns(t)) return;
  g.pose(GRINCH_POSE.sackStand);
  await wait(scene, 900);
  const shown = kit.shownGrinch();
  const top = tree.starPoint;
  if (shown.stolen.length || shown.garlandOff !== null) {
    kit.showGrinch({ ...shown, stolen: [], garlandOff: null, pranks: 0 });
    weather.puff(top.x, top.y + 260, 24, 260, 160, 'spark', [0.3, 0.8]);
    say(scene, top.x, top.y + 40, GRINCH_LINE.returned, 2800);
  } else {
    sky.confetti(stand.x / W, (stand.y - 120) / H);
    say(scene, top.x, top.y + 40, GRINCH_LINE.gift, 2800);
  }
  // без грусти (спека 14.3): хохочет и прыгает от радости, с улыбкой крутит ручку
  g.pose(GRINCH_POSE.giggle);
  await wait(scene, 700);
  if (g.owns(t)) await g.hop(46, t, 2);
  if (!g.owns(t)) return;
  g.pose(GRINCH_POSE.giggle);
  await wait(scene, 500);
  g.pose(GRINCH_POSE.crank);
  await tree.pullLever();
  if (g.owns(t)) g.pose(GRINCH_POSE.giggle);
  kit.stage.lastGarland = true;
  tree.lightGarland(plan.lastGarland.n, plan.lastGarland.colors);
  weather.puff(stand.x + 60, stand.y - 80, 10, 80, 60, 'spark', [0.3, 0.7]);
  const s = tree.slot(1);
  rig.look(s.x + 120, s.y - 120 - plan.lastGarland.n * 70, 1.2, 1.8);
  await wait(scene, 2600);
  if (g.owns(t)) { await g.go([spots.mascots[GRINCH]], RUN, t); g.idle(); g.face(-1); }
  rig.wide(2);
};

/** 5. Номинации: грамота, получившие прыгают, соседи радуются. */
const nominations: ActFn = async (kit, plan, act, { spots }) => {
  const { scene, rig, ceremony } = kit;
  const each = act.ms / Math.max(1, plan.nominations.length);
  for (const n of plan.nominations) {
    const at = n.groups.map((g) => spots.mascots[g]);
    const cx = at.reduce((s, p) => s + p.x, 0) / at.length;
    const cy = at.reduce((s, p) => s + p.y, 0) / at.length;
    rig.look(cx, cy - 220, n.groups.length > 2 ? 1.05 : 1.4, 2.2);
    ceremony.diploma({ title: n.title, groups: n.groups.map((g) => `${g} · ${GROUP_STYLE[g].name}`).join(', '), note: n.note });
    await hopAll(kit, n.groups, 56, 2);
    await wait(scene, Math.max(0, each - 1500));
    ceremony.diploma(null);
    await wait(scene, 500);
  }
  rig.wide(2);
};

/** 6. Звезда: победитель надевает, гирлянды волной, салют pixelfx (полная ёлка — больше и с сиянием). */
const star: ActFn = async (kit, plan, _act, { spots, facts, result }) => {
  const { scene, rig, tree, weather, sky, ceremony } = kit;
  const top = tree.starPoint;
  // спека 14.4: кто надевает и почему (процент победителя), после — общая победа
  const lines = starLines(plan.star, result.percents);
  if (!plan.star.length) {
    rig.look(top.x, top.y + 200, 1.4, 2);
    await wait(scene, 800);
    await tree.putStar();
    weather.puff(top.x, top.y, 26, 180, 140, 'spark', [0.4, 1]);
  } else {
    ceremony.plate(lines.who);
    const runners = plan.star.map((g) => kit.mascots[g]);
    const first = runners[0]!;
    const foot = { x: P(TREE.cx, 0).x, y: TREE.standY * K };
    // звезда в руках у первого; под ним — овал (свечения на персонажах нет)
    const held = hasFrame(scene, TEX.things, 'star') ? scene.add.image(first.x, first.y - 150, TEX.things, 'star').setDepth(DEPTH.fx).setScale(0.45) : null;
    const ring = oval(scene, { x: first.x, y: first.y });
    await wait(scene, 1600);
    rig.follow(first, 1.5);
    await Promise.all(runners.map((m, i) => {
      const t = m.own();
      const tick = scene.time.addEvent({ delay: 16, loop: true, callback: () => { if (m === first) { held?.setPosition(m.x + 30, m.y - m.lift - 170); ring.setPosition(m.x, m.y + 2); } } });
      return m.go([{ x: foot.x + (i - (runners.length - 1) / 2) * 120, y: foot.y }], 520, t).then(() => tick.remove());
    }));
    await wait(scene, 300);
    rig.follow(first, 1.1, 2.4);
    const peak = first.y - top.y - 60;
    first.depthOverride = DEPTH.tint - 10;
    for (const m of runners) m.pose(POSE.reach);
    weather.puff(first.x, first.y, 20, 140, 50);
    const others = runners.slice(1).map((m) => tween(scene, { targets: m, lift: peak * 0.4, duration: 600, yoyo: true, ease: 'Quad.out', onUpdate: () => m.sync() }));
    await tween(scene, { targets: first, lift: peak, duration: 1100, ease: 'Cubic.out', onUpdate: () => { first.sync(); held?.setPosition(first.x + 10, first.y - first.lift - 200); } });
    held?.destroy();
    await tree.putStar();
    ring.destroy();
    weather.puff(top.x, top.y, 30, 200, 160, 'spark', [0.4, 1]);
    rig.look(top.x, top.y + 240, 1.3, 2.4);
    await tween(scene, { targets: first, lift: 0, duration: 900, ease: 'Bounce.out', onUpdate: () => first.sync() });
    await Promise.all(others);
    first.depthOverride = null;
    for (const m of runners) {
      const t = m.own();
      void m.go([spots.mascots[m.group]], RUN, t).then(() => { if (m.owns(t)) { m.idle(); m.face(spots.mascots[m.group].x < TREE.cx * K ? 1 : -1); } });
    }
  }
  // общая победа — плашкой внизу: панель по центру закрыла бы ёлку и салют
  ceremony.plate(lines.common);
  // все гирлянды — волной снизу вверх
  for (const g of allGarlands(facts)) {
    tree.lightGarland(g.tier, g.winners);
    await wait(scene, 380);
  }
  rig.wide(2);
  sky.aurora(plan.bigSalute);
  const colors = GROUPS.map((g) => GROUP_STYLE[g].color);
  await sky.salute(salvoPlan({ full: plan.bigSalute, low: weather.low, seed: 2026, colors }));
  ceremony.plate(null);
};

/** 7. С Новым годом: Круэлла из-за прилавка, трое снизу по дорожке; четверо в ряд, фраза над ними. */
const people: ActFn = async (kit, _plan, _act, { spots, phrase }) => {
  const { scene, rig, ceremony, lead } = kit;
  const crowd = kit.people;
  lead.hide(true);
  crowd.show('lead', P(...SHOP.lead));
  const enter: Record<Exclude<PersonId, 'lead'>, Pt> = { organizer: P(760, 990), sales: P(836, 1010), product: P(912, 990) };
  for (const [id, p] of Object.entries(enter) as [Exclude<PersonId, 'lead'>, Pt][]) crowd.show(id, p);
  rig.look(PICTURE_CAM.x, PICTURE_CAM.y, 1, 2);
  await Promise.all(PEOPLE.map((id, i) => wait(scene, i * 350).then(() => crowd.walk(id, id === 'lead' ? [P(640, 400), P(700, 600), spots.people.lead] : [spots.people[id]], WALK))));
  rig.look(PICTURE_CAM.x, PICTURE_CAM.y, PICTURE_CAM.zoom, 2);
  ceremony.phrase(phrase);
  for (const id of PEOPLE) crowd.pose(id, 'wave');
  void hopAll(kit, GROUPS, 40, 2);
  await wait(scene, 3000);
  for (const id of PEOPLE) crowd.pose(id, 'bow');
  await wait(scene, 1800);
  for (const id of PEOPLE) crowd.pose(id, 'joy');
  await wait(scene, 2200);
  for (const id of PEOPLE) crowd.pose(id, 'stand');
};

const ACTS: Record<ActId, ActFn> = { night, branch, best, grinch, nominations, star, people };

/**
 * Церемония финала (спека финала, раздел 5): семь шагов по плану, каждый не короче своей длительности; в конце —
 * финальная картина. `replay` — повтор из картины: звезду снимают, люди и фраза уходят, всё заново.
 */
export async function ceremonyScene(kit: SceneKit, replay: boolean): Promise<void> {
  const { scene, tree, ceremony, sky } = kit;
  const { snapshot, facts } = kit.latest();
  if (!snapshot.finale) return;
  const r = finaleOf(snapshot, snapshot.finale.cutoff);
  const names = new Map(snapshot.staff.map((e) => [e.id, e.shortName || e.name]));
  const last = facts.weeks.at(-1);
  const plan = ceremonyPlan(r, { names: (id) => names.get(id) ?? '—', lastWeek: { n: last?.n ?? 5, winners: last?.winners ?? [] } });
  const ctx: Ctx = { spots: finalSpots(), facts, phrase: finalePhrase(snapshot.finaleText), result: r };
  if (replay) {
    tree.takeStar();
    kit.people.hideAll();
    kit.lead.hide(false);
    ceremony.phrase(null);
  }
  kit.stage.lastGarland = false;
  ceremony.credits(null);
  for (const act of plan.acts) {
    const t0 = scene.time.now;
    ceremony.act(act.id);
    await ACTS[act.id](kit, plan, act, ctx);
    // шаг не короче своей длительности; время сцены идёт с ускорением (`timeScale`), часы `now` — без
    const spent = (scene.time.now - t0) * scene.time.timeScale;
    if (act.ms > spent) await wait(scene, act.ms - spent);
  }
  sky.aurora(false);
  ceremony.act('picture');
}
