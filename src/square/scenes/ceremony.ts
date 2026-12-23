import * as Phaser from 'phaser';
import { finaleOf } from '@/data/finale';
import type { Facts } from '@/data/facts';
import type { FinaleResult } from '@/engine/finale';
import { GROUPS, type GroupCode } from '@/engine/types';
import { GRINCH_POSE, MASCOT_EXTRA_POSE, POSE } from '../art';
import { SKY } from '../daytime';
import { directorOf, type DirectorSaid } from '../finale/director';
import { finalePhrase } from '../finale/phrase';
import { actorsOf } from '../actors';
import { bowFront, curtainLine, finalSpots, ovalFront, PEOPLE, type PersonId } from '../finale/picture';
import { headcount } from '../finale/kids';
import { FINALE_CREDITS } from '../finale/music';
import { PEOPLE_LINES } from '../finale/party';
import { bestLine, branchLine, ceremonyPlan, GRINCH_LINE, readHops, starLines, type Act, type ActId, type CeremonyPlan } from '../finale/plan';
import { salvoPlan } from '../finale/salute';
import { DEPTH, GROUP_STYLE, H, K, P, pts, SHOP, TO_HOME, TREE, W, type Pt } from '../layout';
import type { Mascot } from '../Mascot';
import { hasFrame, TEX } from '../textures';
import { greet } from './greet';
import { bubble, say, tween, wait, type SceneKit } from './kit';

const GRINCH: GroupCode = 'СР3';
/** Скорость шага маскотов и людей в церемонии (px мира в секунду). */
const RUN = 470;
const WALK = 300;
/** Один подскок `hop` — столько радуются и малыши, пока маскот на овале. */
const HOP_MS = 1020;
/**
 * Кадр финальной картины: чуть ближе общего плана, прижат к верхнему краю площади — звезда в кадре (она у самого верха
 * площади), персонажи внизу; `y` меньше половины кадра — камера упирается в край.
 */
export const PICTURE_CAM = { x: TREE.cx * K, y: 0, zoom: 1.15 } as const;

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

/** Полукруг слева направо: соседи выделенного — рядом в этом порядке. */
const ARC: readonly GroupCode[] = [...GROUPS].sort((a, b) => finalSpots().mascots[a].x - finalSpots().mascots[b].x);
const faceIn = (m: Mascot, spot: Pt) => m.face(spot.x < TREE.cx * K ? 1 : -1);

/** Соседи по полукругу (без самих выделенных). */
function neighbours(groups: readonly GroupCode[]): GroupCode[] {
  const out = new Set<GroupCode>();
  for (const g of groups) {
    const i = ARC.indexOf(g);
    for (const n of [ARC[i - 1], ARC[i + 1]]) if (n && !groups.includes(n)) out.add(n);
  }
  return [...out];
}

/**
 * Соседи поворачиваются к выделенному и хлопают с подскоками (спека 14.2; нет кадра «хлопает» — радость), потом снова
 * лицом к середине.
 */
const cheer = (kit: SceneKit, groups: readonly GroupCode[], at: Pt, spots: Ctx['spots']) =>
  Promise.all(groups.map(async (g, i) => {
    const m = kit.mascots[g];
    const t = m.own();
    await wait(kit.scene, i * 160);
    if (!m.owns(t)) return;
    m.face(at.x - m.x);
    await m.hop(24, t, 3);
    if (m.owns(t) && !m.poseFinale(MASCOT_EXTRA_POSE.clap)) m.pose(POSE.joy);
    await wait(kit.scene, 700);
    if (m.owns(t)) { m.pose(POSE.stand); faceIn(m, spots.mascots[g]); }
  }));

/** Выделенный радуется на овале: подскоки подряд, пока висит плашка (`times` раз). */
const rejoice = (m: Mascot, t: ReturnType<Mascot['own']>, times: number) => { m.pose(POSE.joy); return m.hop(44, t, times); };

/** Конфетти pixelfx над точкой мира. */
const confettiAt = (kit: SceneKit, p: Pt) => kit.sky.confetti(p.x / W, Math.max(0.05, (p.y - 320) / H));

type ActFn = (kit: SceneKit, plan: CeremonyPlan, act: Act, ctx: Ctx) => Promise<void>;
interface Ctx { spots: ReturnType<typeof finalSpots>; facts: Facts; phrase: string; director: DirectorSaid; result: FinaleResult }

/**
 * 1. Ночь: небо темнеет, маскоты выбегают к ёлке все сразу, следом из домиков высыпают малыши, камера едет к ёлке,
 * собрались — машут волной.
 */
const night: ActFn = async (kit, _plan, _act, { spots }) => {
  const { scene, weather, rig, ceremony } = kit;
  weather.setSky(SKY.ночь);
  rig.wide(2);
  ceremony.title('Итоги декабря');
  const run = Promise.all(GROUPS.map((g, i) => toSpot(kit.mascots[g], spots.mascots[g], i * 120)));
  await wait(scene, 1200);
  // финал могли отменить за эту секунду — тогда малышей не выпускаем
  const { snapshot } = kit.latest();
  const kidsOut = snapshot.finale ? kit.kids.runOut(headcount(snapshot.staff, snapshot.finale.cutoff)) : Promise.resolve();
  rig.look(PICTURE_CAM.x, PICTURE_CAM.y + 80, 1.05, 1.2);
  await run;
  // волна приветствий слева направо
  await Promise.all(ARC.map(async (g, i) => {
    const m = kit.mascots[g];
    const t = m.own();
    await wait(scene, i * 260);
    if (!m.owns(t)) return;
    m.pose(POSE.joy);
    await m.hop(30, t, 1);
    if (m.owns(t)) { m.pose(POSE.stand); faceIn(m, spots.mascots[g]); }
  }));
  await kidsOut;
  kit.kids.wave();
  // «Итоги декабря» держатся: камера чуть ближе к ёлке, ещё одна волна
  rig.look(PICTURE_CAM.x, PICTURE_CAM.y, 1.12, 0.8);
  await hopAll(kit, GROUPS, 26, 1);
  await wait(scene, 600);
};

/** 2. Итог филиала: числа набегают, маскоты подпрыгивают волной, в конце счёта — конфетти. */
const branch: ActFn = async (kit, _plan, _act, { result, spots }) => {
  const { scene, ceremony, tree } = kit;
  const count = { k: 0 };
  ceremony.panel(branchLine(result.branch, 0));
  const counting = tween(scene, { targets: count, k: 1, duration: 3400, ease: 'Cubic.out', onUpdate: () => ceremony.panel(branchLine(result.branch, count.k)) });
  const wave = (height: number) => Promise.all(ARC.map(async (g, i) => {
    const m = kit.mascots[g];
    const t = m.own();
    await wait(scene, i * 220);
    if (!m.owns(t)) return;
    m.pose(POSE.joy);
    await m.hop(height, t, 1);
    if (m.owns(t)) { m.pose(POSE.stand); faceIn(m, spots.mascots[g]); }
  }));
  await Promise.all([counting, wave(40)]);
  ceremony.panel(branchLine(result.branch));
  confettiAt(kit, { x: tree.starPoint.x, y: tree.starPoint.y + 500 });
  kit.kids.wave(1300);
  await wave(56);
  await wave(40);
  await wave(48);
  ceremony.panel(null);
  ceremony.title(null);
};

/** 3. Лучшие в группах — по кругу: шаг вперёд, овал, плашка. */
const best: ActFn = async (kit, plan, _act, { spots }) => {
  const { scene, rig, ceremony } = kit;
  ceremony.title('Лучшие в группах');
  const first = plan.best[0] && spots.mascots[plan.best[0].group];
  if (first) rig.look(first.x, first.y - 220, 1.3, 1.4);
  await wait(scene, 1800);
  ceremony.title(null);
  for (const b of plan.best) {
    const m = kit.mascots[b.group];
    const spot = spots.mascots[b.group];
    const front = ovalFront(b.group);
    rig.look(spot.x, spot.y - 220, 1.45, 2.4);
    const t = m.own();
    await m.go([front], RUN, t);
    const o = oval(scene, front);
    const line = bestLine(b.group, b.names, b.value);
    ceremony.plate(line);
    confettiAt(kit, front);
    kit.kids.cheer([b.group], readHops(line) * HOP_MS);
    // камера медленно подъезжает, пока висит плашка; соседи хлопают
    rig.look(spot.x, spot.y - 200, 1.62, 0.9);
    // плашку успевают прочитать: радость по длине текста
    await Promise.all([rejoice(m, t, readHops(line)), cheer(kit, neighbours([b.group]), front, spots)]);
    ceremony.plate(null);
    o.destroy();
    if (m.owns(t)) { await m.go([spot], RUN, t); m.idle(); faceIn(m, spot); }
  }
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
  kit.kids.wave();
  weather.puff(stand.x + 60, stand.y - 80, 10, 80, 60, 'spark', [0.3, 0.7]);
  const s = tree.slot(1);
  rig.look(s.x + 120, s.y - 120 - plan.lastGarland.n * 70, 1.2, 1.8);
  await wait(scene, 2600);
  if (g.owns(t)) { await g.go([spots.mascots[GRINCH]], RUN, t); g.idle(); g.face(-1); }
  rig.wide(2);
};

/** 5. Номинации: грамота, получившие прыгают, соседи радуются. */
const nominations: ActFn = async (kit, plan, _act, { spots }) => {
  const { scene, rig, ceremony } = kit;
  ceremony.title('Номинации');
  rig.look(PICTURE_CAM.x, PICTURE_CAM.y + 80, 1.1, 1.4);
  await hopAll(kit, GROUPS, 30, 1);
  ceremony.title(null);
  for (const n of plan.nominations) {
    const fronts = n.groups.map(ovalFront);
    const cx = fronts.reduce((s, p) => s + p.x, 0) / fronts.length;
    const cy = fronts.reduce((s, p) => s + p.y, 0) / fronts.length;
    const zoom = n.groups.length > 2 ? 1.05 : 1.4;
    rig.look(cx, cy - 220, zoom, 2.2);
    // получившие выбегают на овалы, соседи хлопают, конфетти, камера медленно подъезжает
    const tokens = n.groups.map((g) => kit.mascots[g].own());
    await Promise.all(n.groups.map((g, i) => kit.mascots[g].go([fronts[i]!], RUN, tokens[i]!)));
    const ovals = fronts.map((p) => oval(scene, p));
    const groups = n.groups.map((g) => `${g} · ${GROUP_STYLE[g].name}`).join(', ');
    ceremony.diploma({ title: n.title, groups, note: n.note });
    confettiAt(kit, { x: cx, y: cy });
    kit.kids.cheer(n.groups, readHops(`${n.title} ${groups} ${n.note}`) * HOP_MS);
    rig.look(cx, cy - 200, zoom + 0.15, 0.9);
    await Promise.all([
      ...n.groups.map((g, i) => rejoice(kit.mascots[g], tokens[i]!, readHops(`${n.title} ${groups} ${n.note}`))),
      cheer(kit, n.groups.length > 2 ? [] : neighbours(n.groups), { x: cx, y: cy }, spots),
    ]);
    ceremony.diploma(null);
    for (const o of ovals) o.destroy();
    await Promise.all(n.groups.map(async (g, i) => {
      const m = kit.mascots[g];
      const t = tokens[i]!;
      if (!m.owns(t)) return;
      await m.go([spots.mascots[g]], RUN, t);
      if (m.owns(t)) { m.idle(); faceIn(m, spots.mascots[g]); }
    }));
  }
  rig.wide(2);
};

/** 6. Звезда: победитель надевает, гирлянды волной, поздравление генерального директора, салют pixelfx (полная ёлка — больше и с сиянием). */
const star: ActFn = async (kit, plan, _act, { spots, facts, result, director }) => {
  const { scene, rig, tree, weather, sky, ceremony } = kit;
  const top = tree.starPoint;
  // надели — звезда остаётся, что бы ни пришло с сервера до картины (обновление площади сверяет её с `stage`)
  const putStar = () => { kit.stage.star = true; return tree.putStar(); };
  // спека 14.4: кто надевает и почему (процент победителя), после — общая победа
  const lines = starLines(plan.star, result.percents);
  let home: Promise<unknown> = Promise.resolve();
  if (!plan.star.length) {
    rig.look(top.x, top.y + 200, 1.4, 2);
    await wait(scene, 800);
    await putStar();
    weather.puff(top.x, top.y, 26, 180, 140, 'spark', [0.4, 1]);
  } else {
    ceremony.plate(lines.who);
    kit.kids.cheer(plan.star, 5200);
    const runners = plan.star.map((g) => kit.mascots[g]);
    const first = runners[0]!;
    const foot = { x: P(TREE.cx, 0).x, y: TREE.standY * K };
    // звезда в руках у первого; под ним — овал (свечения на персонажах нет)
    const held = hasFrame(scene, TEX.things, 'star') ? scene.add.image(first.x, first.y - 150, TEX.things, 'star').setDepth(DEPTH.fx).setScale(0.45) : null;
    const ring = oval(scene, { x: first.x, y: first.y });
    {
      const t = first.own();
      first.pose(POSE.joy);
      await first.hop(40, t, 2);
    }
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
    await putStar();
    ring.destroy();
    weather.puff(top.x, top.y, 30, 200, 160, 'spark', [0.4, 1]);
    rig.look(top.x, top.y + 240, 1.3, 2.4);
    await tween(scene, { targets: first, lift: 0, duration: 900, ease: 'Bounce.out', onUpdate: () => first.sync() });
    await Promise.all(others);
    first.depthOverride = null;
    home = Promise.all(runners.map((m) => {
      const t = m.own();
      return m.go([spots.mascots[m.group]], RUN, t).then(() => { if (m.owns(t)) { m.idle(); m.face(spots.mascots[m.group].x < TREE.cx * K ? 1 : -1); } });
    }));
  }
  ceremony.plate(null);
  kit.kids.cheer(GROUPS, 1500);
  // все гирлянды — волной снизу вверх
  for (const g of allGarlands(facts)) {
    tree.lightGarland(g.tier, g.winners);
    await wait(scene, 380);
  }
  rig.wide(2);
  // победитель добежал до места — и все смотрят на гостя
  await Promise.race([home, wait(scene, 4000)]);
  await greet(kit, director, spots);
  // общая победа — плашкой внизу: панель по центру закрыла бы ёлку и салют
  ceremony.plate(lines.common);
  // салют — самый тяжёлый шаг: малыши стоят и смотрят в небо
  kit.kids.still();
  sky.aurora(plan.bigSalute);
  const colors = GROUPS.map((g) => GROUP_STYLE[g].color);
  await sky.salute(salvoPlan({ full: plan.bigSalute, low: weather.low, seed: 2026, colors }));
  ceremony.plate(null);
};

/** 7. С Новым годом: Круэлла из-за прилавка, остальные снизу по дорожке; семеро в ряд, фраза над ними. */
const people: ActFn = async (kit, _plan, _act, { spots, phrase }) => {
  const { scene, rig, ceremony, lead } = kit;
  const crowd = kit.people;
  lead.hide(true);
  crowd.show('lead', P(...SHOP.lead));
  // снизу, из-за края площади, клином: середина чуть впереди
  const enter: Record<Exclude<PersonId, 'lead'>, Pt> = {
    training: P(640, 1020), organizer: P(716, 990), sales: P(836, 1010), product: P(912, 990), trainer: P(984, 1000), recruiter: P(1052, 1020),
  };
  for (const [id, p] of Object.entries(enter) as [Exclude<PersonId, 'lead'>, Pt][]) crowd.show(id, p);
  rig.look(PICTURE_CAM.x, PICTURE_CAM.y, 1, 2);
  await Promise.all(PEOPLE.map((id, i) => wait(scene, i * 260).then(() => crowd.walk(id, id === 'lead' ? [P(640, 400), P(700, 600), spots.people.lead] : [spots.people[id]], WALK))));
  rig.look(PICTURE_CAM.x, PICTURE_CAM.y, PICTURE_CAM.zoom, 2);
  ceremony.phrase(phrase);
  // каждый говорит по слову команде
  const lines = [...PEOPLE_LINES, 'С Новым годом!'];
  for (const [i, id] of PEOPLE.entries()) {
    const p = crowd.at(id);
    // соседи стоят тесно: облачка через одного выше, чтобы не закрывать друг друга
    bubble(scene, p.x, p.y - 250 - (i % 2) * 62, lines[i % lines.length]!, 1500);
    crowd.pose(id, 'wave');
    await wait(scene, 800);
    crowd.pose(id, 'stand');
  }
  // машут зрителю (рука вверх-вниз), маскоты радуются; поклон — следующий шаг
  const waving = (async () => {
    for (let i = 0; i < 8; i++) {
      for (const id of PEOPLE) crowd.pose(id, i % 2 ? 'stand' : 'wave');
      await wait(scene, 380);
    }
  })();
  kit.kids.wave();
  await Promise.all([waving, hopAll(kit, GROUPS, 40, 2)]);
  for (const id of PEOPLE) crowd.pose(id, 'joy');
  await wait(scene, 900);
  for (const id of PEOPLE) crowd.pose(id, 'stand');
};

/** 8. Поклон, как в театре (спека 14.5): люди в ряд, маскоты по краям полумесяцем, поклон — выпрямились — поклон, радость и конфетти, на места. */
const bow: ActFn = async (kit, _plan, _act, { spots }) => {
  const { scene, sky } = kit;
  const line = curtainLine();
  const cast = actorsOf(kit);
  const token = new Map(cast.map((a) => [a.id, a.own()]));
  await Promise.all(cast.map((a) => a.go([line[a.id]], WALK, token.get(a.id)!)));
  for (const a of cast) if (a.owns(token.get(a.id)!)) a.idle();
  await wait(scene, 350);
  // как в театре: сначала каждый по очереди — шаг вперёд, поклон, на место (соседи хлопают), потом все вместе
  const order = [...cast].sort((a, b) => line[a.id].x - line[b.id].x);
  for (const a of order) {
    const t = token.get(a.id)!;
    const spot = line[a.id];
    await a.go([bowFront(a.id)], WALK, t);
    if (a.owns(t)) a.idle();
    for (const o of order) if (o !== a && o.owns(token.get(o.id)!)) o.pose('clap');
    // малыши: своему маскоту — его группа, человеку — все
    kit.kids.cheer(a.id in spots.mascots ? [a.id as GroupCode] : GROUPS, 840);
    await a.bow(t);
    for (const o of order) if (o !== a && o.owns(token.get(o.id)!)) o.pose('stand');
    await a.go([spot], WALK, t);
    if (a.owns(t)) a.idle();
  }
  await wait(scene, 300);
  for (let i = 0; i < 2; i++) {
    await Promise.all(cast.map((a) => a.bow(token.get(a.id)!)));
    await wait(scene, 280);
  }
  for (const a of cast) a.pose('joy');
  kit.kids.cheer(GROUPS, 2200);
  for (const x of [0.3, 0.5, 0.7]) sky.confetti(x, 0.1);
  await Promise.all(cast.map((a, i) => wait(scene, (i % 5) * 90).then(() => a.hop(44, token.get(a.id)!, 2))));
  const home: Record<string, Pt> = { ...spots.mascots, ...spots.people };
  await Promise.all(cast.map(async (a) => {
    const t = token.get(a.id)!;
    await a.go([home[a.id]!], WALK, t);
    if (!a.owns(t)) return;
    a.idle();
    if (a.id in spots.mascots) a.face(home[a.id]!.x < TREE.cx * K ? 1 : -1);
  }));
};

const ACTS: Record<ActId, ActFn> = { night, branch, best, grinch, nominations, star, people, bow };

/**
 * Церемония финала (спека финала, раздел 5, правки 14): шаги по плану, каждый — пока идёт действие; в конце —
 * финальная картина. `replay` — повтор из картины: звезду снимают, люди и фраза уходят, всё заново.
 */
export async function ceremonyScene(kit: SceneKit, replay: boolean): Promise<void> {
  const { tree, ceremony, sky } = kit;
  const { snapshot, facts } = kit.latest();
  if (!snapshot.finale) return;
  const r = finaleOf(snapshot, snapshot.finale.cutoff);
  const names = new Map(snapshot.staff.map((e) => [e.id, e.shortName || e.name]));
  const last = facts.weeks.at(-1);
  const plan = ceremonyPlan(r, { names: (id) => names.get(id) ?? '—', lastWeek: { n: last?.n ?? 5, winners: last?.winners ?? [] } });
  const ctx: Ctx = { spots: finalSpots(), facts, phrase: finalePhrase(snapshot.finaleText), director: directorOf(snapshot.finaleDirector), result: r };
  // наряд директора качаем сразу: понадобится через полторы минуты
  ceremony.greeting.load(ctx.director.look);
  if (replay) {
    tree.takeStar();
    kit.people.hideAll();
    kit.kids.hideAll();
    kit.lead.hide(false);
    ceremony.phrase(null);
  }
  kit.stage.lastGarland = false;
  kit.stage.star = false;
  ceremony.credits(null);
  // шаг длится столько, сколько идёт действие (спека 14.2: без пустых секунд, не «досиживаем» до `act.ms`)
  for (const act of plan.acts) {
    ceremony.act(act.id);
    // музыка: смена на первом шаге с новым номером (`musicCues`), тот же номер — играет дальше
    kit.music.cue(act.music);
    if (act.id === 'people') ceremony.credits(FINALE_CREDITS);
    await ACTS[act.id](kit, plan, act, ctx);
  }
  sky.aurora(false);
  ceremony.act('picture');
}
