import { describe, expect, test } from 'vitest';
import type { Employee } from '@/engine/staff';
import { GROUPS, type GroupCode } from '@/engine/types';
import { DOOR_LEAF, freeGround, K, P, TREE, type Pt } from '../layout';
import { cheerKid, headcount, inKidArea, KID_MAX, KID_POSE, kidPath, kidSpots, makeKids, nextDeed, placeKid, poseKid, sendKid, stepKid, stillKid } from './kids';
import { finalSpots } from './picture';

function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
let n = 0;
const emp = (group: GroupCode, o: Partial<Employee> = {}): Employee => ({
  id: `t${++n}`, name: `Тест ${n}`, shortName: `Тест ${n}`, group, hireDate: null, fireDate: null, baseLevel: 'experienced', hiddenFromRating: false, transfers: [], ...o,
});
const counts = (v: number): Record<GroupCode, number> => Object.fromEntries(GROUPS.map((g) => [g, v])) as Record<GroupCode, number>;
const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
/** Ноябрьский состав: 55 человек. */
const NOW: Record<GroupCode, number> = { СР1: 10, СР2: 7, СР3: 10, СР5: 12, СР6: 6, СР9: 10 };

describe('headcount: по малышу на сотрудника (спека 15.2)', () => {
  test('в штате на дату: принятые позже и уволенные не считаются, день увольнения — уже нет, скрытые из рейтинга — да', () => {
    const staff = [
      emp('СР1'), emp('СР1', { hireDate: '2026-12-29' }), emp('СР1', { hireDate: '2026-12-30' }),
      emp('СР1', { fireDate: '2026-12-29' }), emp('СР1', { fireDate: '2026-12-30' }), emp('СР1', { hiddenFromRating: true }),
    ];
    expect(headcount(staff, '2026-12-29')).toEqual({ ...counts(0), СР1: 4 });
  });

  test('вакансия служебки — не человек, малыша за ней нет', () => {
    expect(headcount([emp('СР1', { name: 'Вакансия СР1-1' }), emp('СР1')], '2026-12-29').СР1).toBe(1);
  });

  test('переведённый — в новой группе с даты перевода', () => {
    const e = emp('СР2', { transfers: [{ date: '2026-12-15', group: 'СР9' }] });
    expect(headcount([e], '2026-12-14')).toEqual({ ...counts(0), СР2: 1 });
    expect(headcount([e], '2026-12-15')).toEqual({ ...counts(0), СР9: 1 });
  });

  test('пустой штат — нули; больше предела — предел', () => {
    expect(headcount([], '2026-12-29')).toEqual(counts(0));
    expect(headcount(Array.from({ length: KID_MAX + 5 }, () => emp('СР5')), '2026-12-29').СР5).toBe(KID_MAX);
  });
});

describe('kidSpots: места малышей', () => {
  const actors = Object.values(finalSpots().mascots);
  for (const [name, c, gap] of [['ноябрьский состав', NOW, 50], ['по 16 на группу', counts(KID_MAX), 34], ['по одному', counts(1), 70]] as const) {
    test(`${name}: сколько просили, порознь, на своей стороне, никто не закрыт маскотом`, () => {
      const s = kidSpots(c);
      const all: Pt[] = [];
      for (const g of GROUPS) {
        expect(s[g]).toHaveLength(c[g]);
        for (const p of s[g]) {
          expect(inKidArea(p)).toBe(true);
          expect(freeGround(p), `${g} ${p.x / K},${p.y / K}`).toBe(true);
          expect(p.x < TREE.cx * K).toBe(['СР1', 'СР2', 'СР6'].includes(g));
          // выше ряда людей и линии поклона: головы актёров там — с 640
          expect(p.y).toBeLessThanOrEqual(648 * K);
        }
        all.push(...s[g]);
      }
      for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) expect(dist(all[i]!, all[j]!)).toBeGreaterThanOrEqual(gap);
      for (const p of all) for (const m of actors) expect(Math.abs(p.x - m.x) < 34 * K && p.y > m.y - 108 * K && p.y < m.y + 50 * K).toBe(false);
    });
  }
  test('на крыше СР6, у фонаря, на скамейке и в кустах малышам не место', () => {
    for (const [x, y] of [[400, 624], [440, 670], [520, 680], [1230, 688], [1285, 640], [390, 440]] as const) expect(inKidArea(P(x, y)), `${x},${y}`).toBe(false);
    expect(inKidArea(P(600, 600))).toBe(true);
  });

  test('ноль людей — ноль мест; места не скачут от вызова к вызову', () => {
    expect(kidSpots(counts(0))).toEqual(Object.fromEntries(GROUPS.map((g) => [g, []])));
    expect(kidSpots(NOW)).toEqual(kidSpots(NOW));
  });
});

test('kidPath: от порога своей двери до места', () => {
  for (const g of GROUPS) {
    const spot = kidSpots(NOW)[g][0]!;
    const path = kidPath(g, spot);
    const d = DOOR_LEAF[g];
    expect(path[0]).toEqual({ x: (d.x + d.w / 2) * K, y: (d.y + d.h) * K });
    expect(path.at(-1)).toEqual(spot);
    expect(path.length).toBeGreaterThanOrEqual(3);
  }
});

describe('шаг малыша', () => {
  const kid = () => makeKids(NOW).find((k) => k.group === 'СР5')!;

  test('makeKids: по одному на место, спрятаны, пока не вышли', () => {
    const all = makeKids(NOW);
    expect(all).toHaveLength(55);
    expect(all.every((k) => !k.out)).toBe(true);
  });

  test('бежит по точкам, кадры бега по пройденному пути, в конце стоит ровно на месте', () => {
    const k = kid();
    sendKid(k, kidPath(k.group, k.home), 400, 200);
    expect(stepKid(k, 150)).toBe(false);
    expect(k.out).toBe(false);
    const frames = new Set<number>();
    let steps = 0;
    while (k.path.length && steps++ < 1000) { stepKid(k, 33); if (k.out && k.path.length) frames.add(k.pose); }
    expect(steps).toBeLessThan(400);
    expect([...frames].sort()).toEqual([...KID_POSE.run]);
    expect({ x: k.x, y: k.y, pose: k.pose, lift: k.lift, size: k.size }).toEqual({ x: k.home.x, y: k.home.y, pose: KID_POSE.stand, lift: 0, size: 1 });
    expect(stepKid(k, 33)).toBe(false);
  });

  test('длинный кадр не проскакивает место; из двери выходит маленьким и дорастает', () => {
    const k = kid();
    sendKid(k, kidPath(k.group, k.home), 400, 0);
    stepKid(k, 16);
    expect(k.size).toBeLessThan(0.7);
    stepKid(k, 60_000);
    expect({ x: k.x, y: k.y }).toEqual(k.home);
  });

  test('болеет: прыгает и машет, потом стоит; стоп — сразу на земле', () => {
    const k = kid();
    sendKid(k, [k.home], 400, 0);
    stepKid(k, 60_000);
    cheerKid(k, 1200, 0);
    let top = 0;
    for (let i = 0; i < 20; i++) { stepKid(k, 33); top = Math.max(top, k.lift); }
    expect(top).toBeGreaterThan(10);
    expect(k.pose).toBe(KID_POSE.joy);
    for (let i = 0; i < 40; i++) stepKid(k, 33);
    expect({ lift: k.lift, pose: k.pose }).toEqual({ lift: 0, pose: KID_POSE.stand });
    cheerKid(k, 5000, 0);
    stepKid(k, 100);
    stillKid(k);
    expect({ lift: k.lift, pose: k.pose, act: k.act }).toEqual({ lift: 0, pose: KID_POSE.stand, act: null });
  });

  test('placeKid: сразу на месте (перезагрузка ТВ), что бы он ни делал', () => {
    const k = kid();
    sendKid(k, kidPath(k.group, k.home), 400, 500);
    placeKid(k);
    expect({ x: k.x, y: k.y, out: k.out, size: k.size, pose: k.pose, path: k.path.length }).toEqual({ ...k.home, out: true, size: 1, pose: KID_POSE.stand, path: 0 });
  });

  test('poseKid: держит позу на земле своё время, потом стоит', () => {
    const k = kid();
    placeKid(k);
    poseKid(k, KID_POSE.throw, 500);
    for (let i = 0; i < 10; i++) { stepKid(k, 33); expect({ pose: k.pose, lift: k.lift }).toEqual({ pose: KID_POSE.throw, lift: 0 }); }
    stepKid(k, 400);
    expect(k.pose).toBe(KID_POSE.stand);
  });

  test('спрятанный малыш не болеет', () => {
    const k = kid();
    cheerKid(k, 1000, 0);
    expect(k.act).toBeNull();
  });
});

describe('праздник: чем заняты малыши', () => {
  const out = () => makeKids(NOW).map((k) => { k.out = true; return k; });

  test('за 400 выборов — паровозик, снежки, пробежка; только свободные; цели в зоне', () => {
    const rnd = seeded(5);
    const kids = out();
    const busy = kids[3]!;
    sendKid(busy, [{ x: 0, y: 0 }], 100, 0);
    const kinds = new Set<string>();
    for (let i = 0; i < 400; i++) {
      const d = nextDeed(rnd, kids)!;
      kinds.add(d.kind);
      const used = d.kind === 'train' ? d.kids : d.kind === 'snowball' ? [d.a, d.b] : [d.kid];
      expect(new Set(used).size).toBe(used.length);
      expect(used).not.toContain(3);
      if (d.kind === 'train') { expect(used.length).toBeGreaterThanOrEqual(3); expect(used.length).toBeLessThanOrEqual(5); expect(new Set(used.map((j) => kids[j]!.group)).size).toBe(1); }
      if (d.kind === 'roam') { expect(inKidArea(d.to)).toBe(true); expect(freeGround(d.to)).toBe(true); }
      if (d.kind === 'snowball') expect(dist(kids[d.a]!, kids[d.b]!)).toBeLessThanOrEqual(260 * K);
    }
    expect([...kinds].sort()).toEqual(['roam', 'snowball', 'train']);
  });

  test('свободных нет — ничего; один — только пробежка', () => {
    const rnd = seeded(9);
    expect(nextDeed(rnd, [])).toBeNull();
    const one = [out()[0]!];
    for (let i = 0; i < 40; i++) expect(nextDeed(rnd, one)!.kind).toBe('roam');
  });
});
