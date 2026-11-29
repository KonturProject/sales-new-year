import type { SceneEvent } from './events';
import { plan, type Planned } from './queue';

/**
 * Режиссёр: сцены по одной. Новые события перепланируют ожидающие (финал и возврат Гринча — вперёд, много покупок —
 * короче; уже начатые покупки этой очереди в счёте). Когда очередь пуста — `onIdle` (сверка с фактами).
 */
export class Director {
  private queue: Planned[] = [];
  private current: Planned | null = null;
  /** покупок, начатых с тех пор, как режиссёр стал занят */
  private started = 0;

  constructor(private readonly play: (p: Planned) => Promise<void>, private readonly onIdle: () => void) {}

  get busy(): boolean { return this.current !== null || this.queue.length > 0; }

  push(list: readonly Planned[]): void {
    if (!list.length) return;
    this.queue = plan([...this.queue, ...list].map((p) => p.event), this.started);
    if (!this.current) void this.next();
  }

  /** Покупки, чья сцена ещё не сыграна или идёт: их вещей на площади пока нет. */
  pending(): Set<number> {
    const ids = new Set<number>();
    for (const p of [this.current, ...this.queue]) if (p?.event.kind === 'purchase') ids.add(p.event.purchase.id);
    return ids;
  }

  /** Идущая сцена. */
  playing(): SceneEvent | null { return this.current?.event ?? null; }

  /** События, чья сцена ещё впереди (идущая — не в счёте). */
  upcoming(): SceneEvent[] {
    return this.queue.map((p) => p.event);
  }

  /** Сброс (смена дня, базовая линия): ожидающие сцены выброшены, идущая доигрывает. */
  clear(): void {
    this.queue = [];
  }

  private async next(): Promise<void> {
    const p = this.queue.shift();
    if (!p) {
      this.current = null;
      this.started = 0;
      this.onIdle();
      return;
    }
    this.current = p;
    if (p.event.kind === 'purchase') this.started++;
    try {
      await this.play(p);
    } catch (e) {
      console.error(e);
    }
    void this.next();
  }
}
