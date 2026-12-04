import { describe, expect, test } from 'vitest';
import type { Snapshot } from '@/data/api';
import { formatRub, RUB_HINT } from '@/engine/format';
import type { SnowSettings } from '@/engine/snow';
import { GROUPS, type GroupCode } from '@/engine/types';
import { snowBody, snowCells, snowFacts, type SnowCells } from './snow';

const none = () => Object.fromEntries(GROUPS.map((g) => [g, null])) as Record<GroupCode, number | null>;
const zeros = () => Object.fromEntries(GROUPS.map((g) => [g, 0])) as Record<GroupCode, number>;

describe('клетки вкладки «Снегурочки»', () => {
  test('snowBody(snowCells(x)) возвращает x: пустые клетки — null, план — копейки', () => {
    const x: SnowSettings = { plans: { 1: { СР1: 34_567_800, СР5: 0 }, 2: {}, 3: { СР9: 150 } }, threshold: { 1: 60, 2: null, 3: 0 }, closed: {} };
    const cells = snowCells(x);
    expect(cells.plans['1'].СР1).toBe('345678');
    expect(cells.plans['3'].СР9).toBe('1,50');
    expect(cells.plans['2'].СР1).toBe('');
    expect(cells.threshold).toEqual({ 1: '60', 2: '', 3: '0' });
    expect(snowBody(cells)).toEqual({
      plans: { 1: { ...none(), СР1: 34_567_800, СР5: 0 }, 2: none(), 3: { ...none(), СР9: 150 } },
      threshold: { 1: 60, 2: null, 3: 0 },
    });
  });

  test('без настроек — все клетки пустые', () => {
    const cells = snowCells(undefined);
    expect(cells.plans['1'].СР3).toBe('');
    expect(cells.threshold).toEqual({ 1: '', 2: '', 3: '' });
  });

  const withPlan = (cells: SnowCells, text: string): SnowCells => ({ ...cells, plans: { ...cells.plans, 1: { ...cells.plans['1'], СР1: text } } });

  test.each(['345 678', '12.500', 'abc', '345\u00a0678'])('план %j — непонятная сумма', (text) => {
    expect(snowBody(withPlan(snowCells(undefined), text))).toEqual({ error: `Неделя 1, СР1: ${RUB_HINT}` });
  });

  test('план больше 1 млрд ₽ — ошибка', () => {
    expect(snowBody(withPlan(snowCells(undefined), '1000000001'))).toEqual({ error: `Неделя 1, СР1: план не больше ${formatRub(100_000_000_000)}` });
  });

  test.each(['50,5', '301', '-1', 'abc'])('порог %j — ошибка', (text) => {
    const cells = snowCells(undefined);
    expect(snowBody({ ...cells, threshold: { ...cells.threshold, 2: text } })).toEqual({ error: 'Порог недели 2: целое число от 0 до 300' });
  });
});

describe('snowFacts', () => {
  test('копейки по неделям; выходные — в своей неделе, вне недель — никуда', () => {
    const money = [
      { date: '2026-12-06', group: 'СР1', kop: 1000 },
      { date: '2026-12-07', group: 'СР1', kop: 100 },
      { date: '2026-12-13', group: 'СР1', kop: 200 },
      { date: '2026-12-14', group: 'СР1', kop: 400 },
      { date: '2026-12-15', group: 'СР5', kop: 50 },
    ] as Snapshot['money'];
    expect(snowFacts({ money } as Snapshot)).toEqual({ 1: { ...zeros(), СР1: 300 }, 2: { ...zeros(), СР1: 400, СР5: 50 }, 3: zeros() });
    expect(snowFacts({} as Snapshot)).toEqual({ 1: zeros(), 2: zeros(), 3: zeros() });
  });
});
