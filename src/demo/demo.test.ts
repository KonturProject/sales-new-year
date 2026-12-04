import { describe, expect, test } from 'vitest';
import { buildFacts, grinchOf } from '@/data/facts';
import { GROUPS } from '@/engine/types';
import { DEMO_SNOW, DEMOS, demoKop, demoSnapshot } from './demo';

describe('демо-снимки', () => {
  test('у каждого демо свой день и «сейчас»', () => {
    expect(DEMOS.map((d) => demoSnapshot(d).serverNow.slice(0, 16))).toEqual([
      '2026-12-01T09:30', '2026-12-03T15:00', '2026-12-10T16:40', '2026-12-24T17:30', '2026-12-29T19:00',
      '2026-12-12T13:00', '2026-12-10T13:00', '2026-12-30T13:00', '2026-12-10T10:00',
    ]);
  });

  test('одинаковый вызов — одинаковые данные', () => {
    expect(JSON.stringify(demoSnapshot('middle'))).toBe(JSON.stringify(demoSnapshot('middle')));
  });

  test('ФИО выдуманные: «Тест СРn-k»', () => {
    expect(demoSnapshot('middle').staff.every((e) => /^Тест СР\d-\d+$/.test(e.name))).toBe(true);
  });

  test('начало: ничего нет; середина: ёлка наполовину, домики начаты; полная — 66 игрушек и все гирлянды', () => {
    const at = (d: (typeof DEMOS)[number]) => { const s = demoSnapshot(d); return buildFacts(s, s.serverNow.slice(0, 10)); };
    expect(at('start').tree.hung).toHaveLength(0);
    const mid = at('middle');
    expect(mid.tree.hung.length).toBeGreaterThan(15);
    expect(mid.tree.hung.length).toBeLessThan(45);
    expect(GROUPS.filter((g) => Object.keys(mid.groups[g].house).length > 0).length).toBeGreaterThan(3);
    const full = at('full');
    expect([full.tree.full, full.litTiers.length]).toEqual([true, 4]);
  });

  test('покупки по карману: ни у кого не уходит в минус', () => {
    for (const d of DEMOS) {
      const s = demoSnapshot(d);
      const f = buildFacts(s, s.serverNow.slice(0, 10));
      for (const g of GROUPS) for (const v of Object.values(f.groups[g].balance)) expect(v, `${d} ${g}`).toBeGreaterThanOrEqual(0);
    }
  });

  test('Гринч: в демо «grinch» он уже украл игрушку', () => {
    const s = demoSnapshot('grinch');
    expect(grinchOf(s, buildFacts(s, '2026-12-10'), s.serverNow).stolen.length).toBeGreaterThan(0);
  });

  test('финал проведён по 29.12', () => {
    expect(demoSnapshot('finale').finale?.cutoff).toBe('2026-12-29');
  });

  test('demoKop: целые рубли от 5 000 до 45 000, одинаково для одного ключа', () => {
    const keys = Array.from({ length: 200 }, (_, i) => `D-${i}`);
    for (const k of keys) {
      const kop = demoKop(k);
      expect(kop % 100, k).toBe(0);
      expect(kop, k).toBeGreaterThanOrEqual(500_000);
      expect(kop, k).toBeLessThanOrEqual(4_500_000);
      expect(demoKop(k)).toBe(kop);
    }
    expect(new Set(keys.map(demoKop)).size).toBeGreaterThan(100);
  });

  test('middle: рубли дня = сумма demoKop счетов дня; сегодня — предварительные с суммами; snow = DEMO_SNOW', () => {
    const s = demoSnapshot('middle');
    const day = s.payments.filter((p) => p.date === '2026-12-09' && p.group === 'СР3');
    expect(day.length).toBeGreaterThan(0);
    expect(s.money?.find((m) => m.date === '2026-12-09' && m.group === 'СР3')?.kop).toBe(day.reduce((sum, p) => sum + demoKop(p.invoice), 0));
    expect(s.provisional.length).toBeGreaterThan(0);
    for (const p of s.provisional) {
      const entries = (s.paymentEntries ?? []).filter((e) => e.group === p.group);
      expect(entries, p.group).toHaveLength(p.count);
      expect(s.money?.find((m) => m.date === p.date && m.group === p.group)?.kop, p.group).toBe(entries.reduce((sum, e) => sum + e.kop, 0));
    }
    expect(s.snow).toEqual(DEMO_SNOW);
    expect(DEMO_SNOW.plans['1'].СР1).toBe(34_567_800);
    expect(DEMO_SNOW.threshold).toEqual({ 1: 50, 2: null, 3: null });
  });

  test('пустое демо — без штата', () => {
    expect(demoSnapshot('empty').staff).toEqual([]);
  });

  test('покупки идут по времени в порядке номеров, сегодняшние — не позже «сейчас»', () => {
    for (const name of DEMOS) {
      const snap = demoSnapshot(name);
      const list = [...snap.purchases].sort((a, b) => a.id - b.id);
      for (let i = 1; i < list.length; i++) expect(list[i]!.at >= list[i - 1]!.at, `${name} №${list[i]!.id}`).toBe(true);
      expect(list.filter((p) => p.at > snap.serverNow).map((p) => p.id), name).toEqual([]);
      expect(list.every((p) => p.at.slice(0, 10) === p.date), name).toBe(true);
    }
  });
});
