import { describe, expect, test } from 'vitest';
import { buy } from '@/engine/testkit';
import type { SceneEvent } from './events';
import { plan } from './queue';

const purchases = (n: number): SceneEvent[] => Array.from({ length: n }, (_, i) => ({ kind: 'purchase', purchase: buy(i + 1, 'СР1', 101, null, { shop: 'gift' }), slot: null }));
const modes = (events: SceneEvent[]) => plan(events).map((p) => p.mode);

describe('plan: очередь сцен', () => {
  test('4 покупки — все полностью', () => {
    expect(modes(purchases(4))).toEqual(['full', 'full', 'full', 'full']);
  });

  test('5 покупок — 2 полностью, 3 коротко', () => {
    expect(modes(purchases(5))).toEqual(['full', 'full', 'short', 'short', 'short']);
  });

  test('12 покупок — 2 полностью, 8 коротко, 2 сразу', () => {
    expect(modes(purchases(12))).toEqual([...Array(2).fill('full'), ...Array(8).fill('short'), ...Array(2).fill('instant')]);
  });

  test('show is last in queue: часовой показ встаёт после всех сцен', () => {
    const events: SceneEvent[] = [{ kind: 'show' }, { kind: 'tier', tier: 1 }, { kind: 'command', command: 'salute', group: null }, ...purchases(1)];
    expect(plan(events).map((p) => p.event.kind)).toEqual(['purchase', 'tier', 'command', 'show']);
  });

  test('порядок: финал, возврат Гринча, покупки, платёжки, остальное; внутри — как пришли', () => {
    const events: SceneEvent[] = [
      { kind: 'payment', group: 'СР1', added: 1 },
      { kind: 'tier', tier: 1 },
      ...purchases(2),
      { kind: 'grinchReturn', hero: 'СР1' },
      { kind: 'command', command: 'salute', group: null },
      { kind: 'finale' },
    ];
    expect(plan(events).map((p) => p.event.kind)).toEqual(['finale', 'grinchReturn', 'purchase', 'purchase', 'payment', 'tier', 'command']);
    expect(plan(events).every((p) => p.mode === 'full')).toBe(true);
  });

  test('уже показанные полностью покупки этой очереди входят в счёт', () => {
    expect(modes(purchases(4))).toEqual(['full', 'full', 'full', 'full']);
    expect(plan(purchases(4), 1).map((p) => p.mode)).toEqual(['full', 'short', 'short', 'short']);
    expect(plan(purchases(3), 2).map((p) => p.mode)).toEqual(['short', 'short', 'short']);
  });
});
