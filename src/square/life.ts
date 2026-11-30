import * as Phaser from 'phaser';
import { GROUPS, type GroupCode } from '@/engine/types';
import { POSE } from './art';
import { cheerLine, pickOther, repeatDue } from './celebrate';
import { DEPTH, GROUP_STYLE, MASCOT_SCALE, P, pts, TO_HOME, type Pt } from './layout';
import type { Mascot, Token } from './Mascot';
import { bubble, tween, wait, type SceneKit } from './scenes/kit';

/** Пауза между движениями эстафеты: каждое длится 0,7–2 с, так что окна без движения дольше 3 с нет (спека 6.3). */
const EVERY_MS = 1800;
/** Пруд внизу справа (кадр площади 1672×941): центр и полуоси дорожки катания. */
const POND = { cx: 1318, cy: 862, rx: 118, ry: 24 };
/** Брусчатка под ёлкой: через неё ходят из одной половины площади в другую, не сквозь заборчик. */
const BELOW_TREE: [number, number] = [836, 705];
const MID_X = P(836, 0).x;
const WALK = 300;

const reversed = <T>(a: readonly T[]): T[] => [...a].reverse();
/**
 * Долгое дело не дольше `ms`: Phaser при перехвате маскота сценой уничтожает его твины без onStop, и ожидание
 * повисло бы навсегда — маскот так и остался бы «занят». По истечении срока дело отпускает маскотов.
 */
const atMost = (scene: Phaser.Scene, p: Promise<void>, ms: number): Promise<void> => Promise.race([p, wait(scene, ms)]);

/** Конец дела: свой маскот (никакая сцена его не забрала) встаёт в покой дома; если он не дома — идёт домой сам. */
function release(m: Mascot, t: Token): void {
  if (!m.owns(t)) return;
  m.sprite.setAngle(0);
  if (m.atHome) {
    m.lift = 0;
    m.idle();
    m.sync();
    return;
  }
  m.lift = 0;
  void m.go([m.home], WALK, t).then(() => { if (m.owns(t)) { m.idle(); m.sync(); } });
}

/** Дорога от домика `from` к домику `to` (без последнего шага к двери): по своей дорожке к ёлке, под ёлкой, по чужой. */
function route(from: GroupCode, to: GroupCode): Pt[] {
  const out = pts(reversed(TO_HOME[from]));
  const there = pts(TO_HOME[to]);
  const a = out.at(-1)!;
  const b = there[0]!;
  if ((a.x < MID_X) !== (b.x < MID_X)) out.push(P(...BELOW_TREE));
  return [...out, ...there];
}

/**
 * Жизнь в покое: по одному, эстафетой — дышит, прыгает, радуется, оглядывается, играет в снежки с соседом, катается
 * на пруду, кружится с соседом за ручки. После платёжки — поздравления: соседи радуются, гость приходит кружиться.
 * Хоровода вокруг ёлки нет (замечание РГ 30.11).
 */
export class Life {
  private last: Mascot | null = null;
  /** заняты долгим делом (визит, пруд, снежки): эстафета их не трогает */
  private readonly busy = new Set<Mascot>();
  /** сколько долгих дел идёт сейчас: новое долгое дело «просто так» — только когда ни одного; поздравления — всегда */
  private roaming = 0;
  private pending: GroupCode | null = null;
  private sale: { group: GroupCode; at: number } | null = null;
  private visitAt: number | null = null;

  constructor(private readonly kit: SceneKit, private readonly calm: () => boolean) {
    kit.scene.time.addEvent({ delay: EVERY_MS, loop: true, callback: () => void this.tick() });
  }

  /** Маскот занят делом жизни площади (каток, гости, снежки): для проверок он «в покое», хоть и не дома. */
  holds(m: Mascot): boolean { return this.busy.has(m); }

  /** Платёжка группы: как только площадь свободна — поздравления и гость. */
  celebrate(group: GroupCode): void {
    this.pending = group;
    this.sale = { group, at: Date.parse(this.kit.now()) };
    this.visitAt = null;
  }

  private free(): Mascot[] {
    return GROUPS.map((g) => this.kit.mascots[g]).filter((m) => m.atHome && m.ready && !this.busy.has(m));
  }

  private async tick(): Promise<void> {
    if (!this.calm()) return;
    if (this.pending === null && this.sale && repeatDue({ saleAt: this.sale.at, visitAt: this.visitAt, now: this.kit.now() })) {
      this.pending = this.sale.group;
    }
    if (this.pending !== null) {
      const g = this.pending;
      const seller = this.kit.mascots[g];
      if (seller.atHome && seller.ready && !this.busy.has(seller)) {
        this.pending = null;
        this.visitAt = Date.parse(this.kit.now());
        void this.party(seller);
        return;
      }
    }
    const free = this.free().filter((m) => m !== this.last);
    const m = Phaser.Utils.Array.GetRandom(free) as Mascot | undefined;
    if (!m) return;
    this.last = m;
    const roll = Math.random() * 12;
    if (roll < 2.5) return this.breathe(m);
    if (roll < 4.5) return this.solo(m, (t) => m.hop(34, t));
    if (roll < 6.5) return this.solo(m, async () => {
      m.pose(POSE.joy);
      await tween(this.kit.scene, { targets: m.sprite, angle: 3, duration: 650, yoyo: true, repeat: 1, ease: 'Sine.inOut' });
    });
    if (roll < 8.5) return this.solo(m, async (t) => {
      await m.turn(-1, t);
      await wait(this.kit.scene, 900);
      await m.turn(1, t);
      await wait(this.kit.scene, 300);
    });
    if (roll < 10.4) return this.snowballs(m);
    if (this.roaming > 0) return this.breathe(m);
    if (roll < 11.2) return this.skate(m);
    return this.spinWithNeighbour(m);
  }

  private async solo(m: Mascot, act: (t: Token) => Promise<void>): Promise<void> {
    const t = m.own();
    await act(t);
    if (m.owns(t)) { m.idle(); m.sprite.setAngle(0); m.sync(); }
  }

  private breathe(m: Mascot): Promise<void> {
    return this.solo(m, () => tween(this.kit.scene, { targets: m.sprite, scaleY: MASCOT_SCALE * 1.03, scaleX: MASCOT_SCALE * 0.99, duration: 1300, yoyo: true, ease: 'Sine.inOut' }));
  }

  /** Снежки: бросает соседу, тот подпрыгивает и иногда бросает в ответ. */
  private async snowballs(a: Mascot): Promise<void> {
    const others = this.free().filter((m) => m !== a);
    const b = others.sort((x, y) => Math.hypot(x.x - a.x, x.y - a.y) - Math.hypot(y.x - a.x, y.y - a.y))[0];
    if (!b) return this.breathe(a);
    this.busy.add(a).add(b);
    const ta = a.own();
    const tb = b.own();
    try {
      await atMost(this.kit.scene, (async () => {
        await this.throwBall(a, b, ta, tb);
        if (Math.random() < 0.5 && a.owns(ta) && b.owns(tb)) {
          await wait(this.kit.scene, 300);
          await this.throwBall(b, a, tb, ta);
        }
      })(), 7000);
    } finally {
      release(a, ta);
      release(b, tb);
      this.busy.delete(a);
      this.busy.delete(b);
    }
  }

  private async throwBall(from: Mascot, to: Mascot, tf: Token, tt: Token): Promise<void> {
    const { scene, weather } = this.kit;
    await from.turn(to.x - from.x, tf);
    if (!from.owns(tf)) return;
    from.pose(POSE.reach);
    weather.puff(from.x + 26, from.y - 6, 6, 40, 20);
    await wait(scene, 420);
    const s = { x: from.x, y: from.y - 150 };
    const e = { x: to.x, y: to.y - 130 };
    const ball = scene.add.image(s.x, s.y, 'flake').setDepth(DEPTH.fx).setScale(1);
    const arc = 120 + Math.hypot(e.x - s.x, e.y - s.y) * 0.18;
    const o = { k: 0 };
    from.pose(POSE.joy);
    await tween(scene, {
      targets: o, k: 1, duration: 520 + Math.hypot(e.x - s.x, e.y - s.y) * 0.25, ease: 'Linear',
      onUpdate: () => ball.setPosition(s.x + (e.x - s.x) * o.k, s.y + (e.y - s.y) * o.k - Math.sin(Math.PI * o.k) * arc).setRotation(o.k * 6),
    });
    weather.puff(e.x, e.y, 10, 60, 30);
    ball.destroy();
    if (to.owns(tt)) await to.hop(26, tt);
  }

  /** Катание на пруду: дойти до льда, два круга с наклоном в повороте, домой. */
  private async skate(m: Mascot): Promise<void> {
    this.roaming++;
    this.busy.add(m);
    const t = m.own();
    try {
      await atMost(this.kit.scene, (async () => {
        const toPond = [...pts(reversed(TO_HOME[m.group])), P(1120, 800)];
        const start = P(POND.cx - POND.rx, POND.cy);
        await m.go([...toPond, start], WALK, t);
        if (!m.owns(t)) return;
        m.pose(POSE.stand);
        const o = { a: Math.PI };
        await tween(this.kit.scene, {
          targets: o, a: Math.PI * 5, duration: 7600, ease: 'Sine.inOut',
          onUpdate: () => {
            if (!m.owns(t)) return;
            const c = P(POND.cx, POND.cy);
            const r = P(POND.rx, POND.ry);
            m.x = c.x + Math.cos(o.a) * r.x;
            m.y = c.y + Math.sin(o.a) * r.y;
            m.face(-Math.sin(o.a));
            m.sprite.setAngle(Math.cos(o.a) * 7);
            m.sync();
          },
        });
        if (!m.owns(t)) return;
        m.sprite.setAngle(0);
        await m.go([...reversed(toPond), m.home], WALK, t);
      })(), 45_000);
    } finally {
      release(m, t);
      this.busy.delete(m);
      this.roaming--;
    }
  }

  /** Сосед приходит в гости кружиться за ручки (без платёжки — просто так). */
  private async spinWithNeighbour(host: Mascot): Promise<void> {
    const guestGroup = pickOther(GROUPS, GROUPS.filter((g) => !this.free().includes(this.kit.mascots[g]) || g === host.group), Math.random);
    if (!guestGroup) return this.breathe(host);
    return this.visit(host, this.kit.mascots[guestGroup], null);
  }

  /** После платёжки: двое соседей поздравляют, случайный гость приходит кружиться. */
  private async party(seller: Mascot): Promise<void> {
    const name = GROUP_STYLE[seller.group].name;
    const others = Phaser.Utils.Array.Shuffle(this.free().filter((m) => m !== seller)) as Mascot[];
    // гость — не из поздравляющих: тот, кто подпрыгивает, не «дома», и визит бы не начался
    const guest = others[0];
    const cheering = others.slice(1, 3);
    cheering.forEach((m, i) => {
      bubble(this.kit.scene, m.x, m.y - 250, cheerLine(Math.floor(Math.random() * 100) + i, name), 1700);
      void this.solo(m, (t) => wait(this.kit.scene, i * 250).then(() => m.hop(30, t)));
    });
    if (!guest) return;
    const guestGroup = guest.group;
    await wait(this.kit.scene, 600);
    await this.visit(seller, this.kit.mascots[guestGroup], cheerLine(Math.floor(Math.random() * 100), name));
  }

  /** Гость идёт к домику хозяина, они берутся за ручки и кружатся, гость идёт домой. */
  private async visit(host: Mascot, guest: Mascot, line: string | null): Promise<void> {
    if (this.busy.has(host) || this.busy.has(guest) || !guest.atHome) return;
    this.roaming++;
    this.busy.add(host).add(guest);
    const th = host.own();
    const tg = guest.own();
    const { scene, weather } = this.kit;
    try {
      await atMost(scene, (async () => {
        const side = host.home.x < MID_X ? 1 : -1;
        const spot = { x: host.home.x + side * 180, y: host.home.y + 20 };
        const path = route(guest.group, host.group);
        await guest.go([...path, spot], WALK, tg);
        if (!guest.owns(tg) || !host.owns(th)) return;
        host.face(side);
        guest.face(-side);
        if (line) bubble(scene, guest.x, guest.y - 250, line, 1600);
        host.pose(POSE.joy);
        guest.pose(POSE.joy);
        await wait(scene, line ? 900 : 300);
        // кружатся за ручки: оба по эллипсу вокруг середины, лицом друг к другу
        const c = { x: (host.x + guest.x) / 2, y: (host.y + guest.y) / 2 };
        const r = Math.hypot(host.x - guest.x, host.y - guest.y) / 2;
        const a0 = Math.atan2((host.y - c.y) / 0.38, host.x - c.x);
        const o = { a: a0 };
        await tween(scene, {
          targets: o, a: a0 + Math.PI * 4, duration: 3200, ease: 'Sine.inOut',
          onUpdate: () => {
            if (!host.owns(th) || !guest.owns(tg)) return;
            host.x = c.x + Math.cos(o.a) * r;
            host.y = c.y + Math.sin(o.a) * r * 0.38;
            guest.x = c.x - Math.cos(o.a) * r;
            guest.y = c.y - Math.sin(o.a) * r * 0.38;
            host.face(guest.x - host.x);
            guest.face(host.x - guest.x);
            host.sync();
            guest.sync();
          },
        });
        weather.puff(c.x, c.y - 20, 10, 90, 40, 'spark', [0.3, 0.6]);
        if (host.owns(th)) await host.go([host.home], 160, th);
        if (host.owns(th)) { host.idle(); host.sync(); }
        if (guest.owns(tg)) await guest.go([...reversed(path), guest.home], WALK, tg);
      })(), 60_000);
    } finally {
      release(host, th);
      release(guest, tg);
      this.busy.delete(host);
      this.busy.delete(guest);
      this.roaming--;
    }
  }
}
