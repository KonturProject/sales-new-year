import { describe, expect, test } from 'vitest';
import { GROUPS } from '@/engine/types';
import { SNOW_POSE } from '../art';
import { DANCE_OF, danceBeatMs, danceSteps, type DanceId, type Move } from './dance';

const IDS: DanceId[] = ['jig', 'maracas', 'twist', 'snow', 'tango', 'disco'];
const FRAMES = new Set<number>([SNOW_POSE.stand, SNOW_POSE.idle, SNOW_POSE.joy, SNOW_POSE.phew, SNOW_POSE.step, ...SNOW_POSE.dance]);
const [D1, D2, D3] = SNOW_POSE.dance;
/** Финальная поза — по таблице спеки, раздел 7. */
const END: Record<DanceId, number> = { jig: SNOW_POSE.joy, maracas: D3, twist: D2, snow: SNOW_POSE.joy, tango: D3, disco: D2 };

test('танцы по группам — как в спеке', () => {
  expect(DANCE_OF).toEqual({ СР1: 'jig', СР2: 'maracas', СР3: 'twist', СР5: 'snow', СР6: 'tango', СР9: 'disco' });
  expect(Object.keys(DANCE_OF).sort()).toEqual([...GROUPS].sort());
});

describe.each(IDS)('%s', (id) => {
  const d = danceSteps(id, 450);
  const all: Move[] = [...d.intro, ...d.loop, ...d.outro];

  test('начало — радость, 0,4 с', () => {
    expect(d.introMs).toBe(400);
    expect(d.intro[0]).toMatchObject({ at: 0, frame: SNOW_POSE.joy });
  });

  test('середина — 4 или 8 долей, моменты по порядку внутри', () => {
    expect([4, 8]).toContain(d.loopMs / 450);
    expect(d.loop[0].at).toBe(0);
    d.loop.forEach((m, i) => {
      expect(m.at).toBeGreaterThanOrEqual(0);
      expect(m.at).toBeLessThan(d.loopMs);
      if (i) expect(m.at).toBeGreaterThan(d.loop[i - 1].at);
    });
  });

  test('конец — 0,8 с, своя финальная поза', () => {
    expect(d.outroMs).toBe(800);
    expect(d.outro.at(-1)!.frame).toBe(END[id]);
    expect(d.outro.every((m) => m.at < d.outroMs)).toBe(true);
  });

  test('со своего места не уходит, мешок не закрывает: сдвиг ±1,5, подскок до 1,2, наклон ±7°', () => {
    for (const m of all) {
      expect(Math.abs(m.dx)).toBeLessThanOrEqual(1.5);
      expect(m.hop).toBeGreaterThanOrEqual(0);
      expect(m.hop).toBeLessThanOrEqual(1.2);
      expect(Math.abs(m.angle)).toBeLessThanOrEqual(7);
      expect(FRAMES.has(m.frame)).toBe(true);
    }
  });

  test('середина в такт: моменты кратны полудоле', () => {
    for (const m of d.loop) expect(m.at % 225).toBe(0);
    expect(danceSteps(id, 500).loopMs).toBe((d.loopMs / 450) * 500);
  });
});

test('шесть танцев различимы', () => {
  const sig = IDS.map((id) => danceSteps(id, 450).loop.map((m) => `${m.frame}${m.flip ? 'f' : ''}${m.dx}`).join(' '));
  expect(new Set(sig).size).toBe(6);
});

test('в танцах есть танцевальные позы листа', () => {
  const used = new Set(IDS.flatMap((id) => danceSteps(id, 450).loop.map((m) => m.frame)));
  for (const f of [D1, D2, D3, SNOW_POSE.step]) expect(used.has(f)).toBe(true);
});

test('danceBeatMs: доля песни ×2 или ÷2 — ближе всего к 450 мс', () => {
  expect(danceBeatMs(120)).toBe(500);
  expect(danceBeatMs(150)).toBe(400);
  expect(danceBeatMs(75)).toBe(400);
  expect(danceBeatMs(100)).toBe(600);
});
