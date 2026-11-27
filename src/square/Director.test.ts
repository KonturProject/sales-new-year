import { describe, expect, test } from 'vitest';
import { buy } from '@/engine/testkit';
import { Director } from './Director';
import type { SceneEvent } from './events';
import { plan, type Planned } from './queue';

const purchase = (id: number): SceneEvent => ({ kind: 'purchase', purchase: buy(id, 'СР1', 101, null, { shop: 'gift' }), slot: null });
const label = (p: Planned) => (p.event.kind === 'purchase' ? `p${p.event.purchase.id}:${p.mode}` : p.event.kind);

/** Сцены играются по команде теста: `step()` завершает текущую. */
function rig() {
  const played: string[] = [];
  let finish: (() => void) | null = null;
  let idle = 0;
  const d = new Director((p) => { played.push(label(p)); return new Promise<void>((r) => { finish = r; }); }, () => { idle++; });
  const step = async () => { const f = finish; finish = null; f?.(); await new Promise((r) => setTimeout(r, 0)); };
  return { d, played, step, idle: () => idle };
}

describe('Director: очередь сцен', () => {
  test('по одной, по порядку; занят, пока есть сцены; в конце — «свободен»', async () => {
    const { d, played, step, idle } = rig();
    d.push(plan([purchase(1), { kind: 'payment', group: 'СР2', added: 1 }]));
    expect(d.busy).toBe(true);
    expect(played).toEqual(['p1:full']);
    await step();
    expect(played).toEqual(['p1:full', 'payment']);
    await step();
    expect(d.busy).toBe(false);
    expect(idle()).toBe(1);
  });

  test('новые события перепланируют ожидающие: возврат Гринча — вперёд, много покупок — короче', async () => {
    const { d, played, step } = rig();
    d.push(plan([purchase(1), purchase(2)]));
    d.push(plan([purchase(3), purchase(4), purchase(5), { kind: 'grinchReturn', hero: 'СР1' }]));
    await step();
    await step();
    await step();
    // накопилось 5 покупок вместе с идущей: идущая и следующая — полностью, остальные коротко
    expect(played).toEqual(['p1:full', 'grinchReturn', 'p2:full', 'p3:short']);
    await step();
    expect(played.at(-1)).toBe('p4:short');
  });

  test('ждущие и текущая покупки — «ещё не показаны»', async () => {
    const { d, step } = rig();
    d.push(plan([purchase(7), purchase(8)]));
    expect([...d.pending()].sort()).toEqual([7, 8]);
    await step();
    expect([...d.pending()]).toEqual([8]);
    await step();
    expect(d.pending().size).toBe(0);
  });

  test('сброс (смена дня): очередь пуста, текущая сцена доигрывает без продолжения', async () => {
    const { d, played, step } = rig();
    d.push(plan([purchase(1), purchase(2)]));
    d.clear();
    await step();
    expect(played).toEqual(['p1:full']);
    expect(d.busy).toBe(false);
  });
});
