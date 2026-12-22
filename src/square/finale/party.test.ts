import { describe, expect, test } from 'vitest';
import { GROUPS } from '@/engine/types';
import { K, TREE } from '../layout';
import { chaseLoop, inPartyArea, nextScene, partyLimit, PEOPLE_LINES, REPLIES, THANKS, type PartyScene } from './party';
import { finalSpots, PEOPLE } from './picture';

/** Детерминированный генератор (mulberry32). */
function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const ALL = [...GROUPS, ...PEOPLE];
const actorsOf = (s: PartyScene) => (s.kind === 'rest' ? [s.a] : [s.a, s.b]);

describe('праздник на площади (спека 14.6)', () => {
  test('фразы: до 28 знаков, без цифр; 16 благодарностей, ответы и слова людей', () => {
    expect(THANKS).toHaveLength(16);
    expect(THANKS).toContain('Спасибо за этот год!');
    expect(REPLIES).toEqual(['И тебе спасибо!', 'Взаимно!', 'Ура!', 'С праздником!']);
    expect(PEOPLE_LINES).toEqual(['Горжусь вами!', 'Спасибо, команда!', 'Вы — лучшие!', 'Так держать!', 'Вот это команда!', 'Вы — молодцы!']);
    for (const line of [...THANKS, ...REPLIES, ...PEOPLE_LINES]) {
      expect(line.length).toBeLessThanOrEqual(28);
      expect(line).not.toMatch(/\d/);
    }
  });

  test('сценка — только из свободных, двое разные; один свободный — отдых; никого — ничего', () => {
    const rnd = seeded(7);
    for (let i = 0; i < 300; i++) {
      const free = ALL.filter(() => rnd() < 0.6);
      const s = nextScene(rnd, free);
      if (!free.length) { expect(s).toBeNull(); continue; }
      expect(s).not.toBeNull();
      for (const id of actorsOf(s!)) expect(free).toContain(id);
      if (s!.kind !== 'rest') expect(s!.a).not.toBe(s!.b);
      if (free.length === 1) expect(s!.kind).toBe('rest');
    }
    expect(nextScene(rnd, [])).toBeNull();
  });

  test('за 300 выборов — все четыре вида; реплики разговора — из списков, люди говорят и свои слова', () => {
    const rnd = seeded(2026);
    const kinds = new Set<string>();
    let personLine = false;
    for (let i = 0; i < 300; i++) {
      const s = nextScene(rnd, ALL)!;
      kinds.add(s.kind);
      if (s.kind !== 'talk') continue;
      expect(s.lines.length).toBeGreaterThanOrEqual(2);
      expect(s.lines.length).toBeLessThanOrEqual(3);
      const firsts = (PEOPLE as readonly string[]).includes(s.a) ? [...THANKS, ...PEOPLE_LINES] : [...THANKS];
      expect(firsts).toContain(s.lines[0]);
      expect(REPLIES).toContain(s.lines[1]);
      if (s.lines[2]) expect(firsts).toContain(s.lines[2]);
      if ((PEOPLE_LINES as readonly string[]).includes(s.lines[0]!)) personLine = true;
    }
    expect([...kinds].sort()).toEqual(['chase', 'rest', 'snowballs', 'talk']);
    expect(personLine).toBe(true);
  });

  test('снежки — 2–3 броска; одновременно сценок: 3, в лёгком режиме 2', () => {
    const rnd = seeded(11);
    for (let i = 0; i < 200; i++) {
      const s = nextScene(rnd, ALL)!;
      if (s.kind === 'snowballs') { expect(s.rounds).toBeGreaterThanOrEqual(2); expect(s.rounds).toBeLessThanOrEqual(3); }
    }
    expect(partyLimit(false)).toBe(3);
    expect(partyLimit(true)).toBe(2);
  });

  test('кольцо догонялок — вокруг заборчика ёлки, внутри площади праздника; места картины — тоже внутри', () => {
    const loop = chaseLoop();
    expect(loop.length).toBeGreaterThanOrEqual(12);
    const cx = TREE.cx * K;
    for (const p of loop) {
      expect(inPartyArea(p)).toBe(true);
      // вне заборчика: от центра ствола не ближе 150 по x или 60 по y (эллипс)
      expect(((p.x - cx) / (150 * K)) ** 2 + ((p.y - (TREE.standY - 8) * K) / (60 * K)) ** 2).toBeGreaterThan(1);
    }
    expect(loop.some((p) => p.x < cx) && loop.some((p) => p.x > cx)).toBe(true);
    const s = finalSpots();
    for (const p of [...Object.values(s.mascots), ...Object.values(s.people)]) expect(inPartyArea(p)).toBe(true);
  });
});
