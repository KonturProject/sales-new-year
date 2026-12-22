/**
 * Праздник на площади после финала (спека 14.6): под фразой тринадцать актёров живут праздником до января — разговоры
 * облачками благодарности, снежки, догонялки вокруг ёлки, отдых с приветом зрителю. Две-три сценки сразу (в лёгком
 * режиме — одна-две), у каждой срок; в конце сценки актёры возвращаются на места картины. Сцена очереди забирает
 * актёров жетоном (`own()`), праздник в это время новых сценок не начинает.
 */
import * as Phaser from 'phaser';
import { actorsOf, type Actor, type ActorId } from './actors';
import { beside, chaseLoop, inPartyArea, nextScene, partyLimit, type PartyScene } from './finale/party';
import { isPerson } from './finale/picture';
import { DEPTH, K, TREE, type Pt } from './layout';
import type { Token } from './Mascot';
import { bubble, tween, wait, type SceneKit } from './scenes/kit';

const TICK_MS = 1200;
const WALK = 300;
const RUN = 430;
/** Сценка дольше — актёры отпускаются (твины уничтожены сценой — ожидание иначе повисло бы). */
const LIMIT_MS = 22_000;

const atMost = (scene: Phaser.Scene, p: Promise<void>, ms: number): Promise<void> => Promise.race([p, wait(scene, ms)]);

export class Party {
  private running = false;
  private timer: Phaser.Time.TimerEvent | null = null;
  private readonly busy = new Set<ActorId>();
  private readonly balls = new Set<Phaser.GameObjects.Arc>();
  private scenes = 0;
  /** поколение: после `stop()` старые сценки ничего не убирают за новыми */
  private gen = 0;
  readonly stats = { talk: 0, snowballs: 0, chase: 0, rest: 0 };

  constructor(
    private readonly kit: SceneKit,
    /** места картины: куда актёр возвращается после сценки */
    private readonly spots: () => Record<ActorId, Pt>,
    /** можно начинать сценки (очередь сцен пуста) */
    private readonly calm: () => boolean,
    private readonly rnd: () => number = Math.random,
  ) {}

  get active(): boolean { return this.running; }
  /** Актёр занят сценкой праздника — не «на месте», но и не потерян (для проверок и `settle`). */
  holds(id: ActorId): boolean { return this.busy.has(id); }
  /** Для проверок: точка — на открытой части площади. */
  inArea(p: Pt): boolean { return inPartyArea(p); }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.timer = this.kit.scene.time.addEvent({ delay: TICK_MS, loop: true, callback: () => this.tick() });
  }

  /** Остановить: сценки бросаются (актёров забирает тот, кто остановил), снежки убираются. */
  stop(): void {
    if (!this.running) return;
    this.running = false;
    this.gen++;
    this.timer?.remove();
    this.timer = null;
    for (const b of this.balls) b.destroy();
    this.balls.clear();
    this.busy.clear();
    this.scenes = 0;
  }

  private tick(): void {
    if (!this.running || !this.calm() || this.scenes >= partyLimit(this.kit.weather.low)) return;
    const cast = actorsOf(this.kit);
    const free = cast.filter((a) => !this.busy.has(a.id)).map((a) => a.id);
    const s = nextScene(this.rnd, free);
    if (s) void this.run(s, cast);
  }

  private async run(s: PartyScene, cast: Actor[]): Promise<void> {
    const ids = s.kind === 'rest' ? [s.a] : [s.a, s.b];
    const actors = ids.map((id) => cast.find((a) => a.id === id)!);
    const tokens = actors.map((a) => a.own());
    const gen = this.gen;
    for (const id of ids) this.busy.add(id);
    this.scenes++;
    this.stats[s.kind]++;
    const [a, b] = actors as [Actor, Actor | undefined];
    const [ta, tb] = tokens as [Token, Token | undefined];
    try {
      await atMost(this.kit.scene, (async () => {
        if (s.kind === 'talk') await this.talk(a, b!, ta, tb!, s.lines);
        else if (s.kind === 'snowballs') await this.snowballs(a, b!, ta, tb!, s.rounds);
        else if (s.kind === 'chase') await this.chase(a, b!, ta, tb!);
        else await this.rest(a, ta);
        await Promise.all(actors.map((x, i) => this.back(x, tokens[i]!)));
      })(), LIMIT_MS);
    } finally {
      if (gen === this.gen) {
        for (const id of ids) this.busy.delete(id);
        this.scenes = Math.max(0, this.scenes - 1);
      }
    }
  }

  /** На место картины; маскоты — лицом к середине, люди — к зрителю. */
  private async back(x: Actor, t: Token): Promise<void> {
    if (!x.owns(t)) return;
    const to = this.spots()[x.id];
    await x.go([to], WALK, t);
    if (!x.owns(t)) return;
    x.idle();
    if (!isPerson(x.id)) x.face(to.x < TREE.cx * K ? 1 : -1);
  }

  private say(x: Actor, text: string, ms: number): void {
    const h = x.head();
    bubble(this.kit.scene, h.x, h.y, text, ms);
  }

  /** Разговор: второй подходит к первому, по очереди облачка, в конце оба радуются. */
  private async talk(a: Actor, b: Actor, ta: Token, tb: Token, lines: string[]): Promise<void> {
    const { scene } = this.kit;
    await b.go([beside(a, b, 175)], WALK, tb);
    if (!a.owns(ta) || !b.owns(tb)) return;
    a.face(b.x - a.x);
    b.face(a.x - b.x);
    for (const [i, line] of lines.entries()) {
      const who = i % 2 ? b : a;
      const t = i % 2 ? tb : ta;
      if (!who.owns(t)) return;
      who.pose('talk');
      this.say(who, line, 1700);
      await wait(scene, 1950);
      if (who.owns(t)) who.pose('stand');
    }
    a.pose('clap');
    b.pose('clap');
    await Promise.all([a.hop(26, ta, 1), b.hop(26, tb, 1)]);
  }

  /** Снежки: сходятся на бросок, по очереди кидают; в кого попали — смеётся и подпрыгивает. */
  private async snowballs(a: Actor, b: Actor, ta: Token, tb: Token, rounds: number): Promise<void> {
    await b.go([beside(a, b, 380)], WALK, tb);
    for (let i = 0; i < rounds; i++) {
      const [from, to, tf, tt] = i % 2 ? [b, a, tb, ta] as const : [a, b, ta, tb] as const;
      if (!from.owns(tf) || !to.owns(tt)) return;
      await this.throwBall(from, to, tf, tt);
      await wait(this.kit.scene, 250);
    }
  }

  private async throwBall(from: Actor, to: Actor, tf: Token, tt: Token): Promise<void> {
    const { scene, weather } = this.kit;
    from.face(to.x - from.x);
    to.face(from.x - to.x);
    from.pose('throw');
    await wait(scene, 420);
    if (!from.owns(tf)) return;
    const s = { x: from.x, y: from.y - 160 };
    const e = { x: to.x, y: to.y - 140 };
    const ball = scene.add.circle(s.x, s.y, 13, 0xffffff).setStrokeStyle(3, 0xbcd2ea).setDepth(DEPTH.fx);
    this.balls.add(ball);
    const arc = 110 + Math.hypot(e.x - s.x, e.y - s.y) * 0.18;
    const o = { k: 0 };
    from.pose('stand');
    await tween(scene, {
      targets: o, k: 1, duration: 520 + Math.hypot(e.x - s.x, e.y - s.y) * 0.25, ease: 'Linear',
      onUpdate: () => ball.setPosition(s.x + (e.x - s.x) * o.k, s.y + (e.y - s.y) * o.k - Math.sin(Math.PI * o.k) * arc),
    });
    ball.destroy();
    this.balls.delete(ball);
    if (!this.running) return;
    weather.puff(e.x, e.y, 10, 60, 30);
    if (!to.owns(tt)) return;
    to.pose('joy');
    await to.hop(28, tt, 1);
  }

  /** Догонялки: круг вокруг ёлки, второй бежит следом; на втором круге — наоборот. */
  private async chase(a: Actor, b: Actor, ta: Token, tb: Token): Promise<void> {
    const loop = chaseLoop();
    const start = loop.reduce((best, p, i) => (Math.hypot(p.x - a.x, p.y - a.y) < Math.hypot(loop[best]!.x - a.x, loop[best]!.y - a.y) ? i : best), 0);
    const ring = [...loop.slice(start), ...loop.slice(0, start), loop[start]!];
    // за своим маскотом увязываются малыши группы
    if (!isPerson(a.id)) this.kit.kids.follow(a.id, ring, 1300);
    await Promise.all([a.go(ring, RUN, ta), wait(this.kit.scene, 650).then(() => b.go(ring, RUN, tb))]);
    if (!a.owns(ta) || !b.owns(tb)) return;
    const back = [...ring].reverse();
    await Promise.all([b.go(back, RUN, tb), wait(this.kit.scene, 650).then(() => a.go(back, RUN, ta))]);
    if (a.owns(ta) && b.owns(tb)) { a.pose('joy'); b.pose('joy'); await Promise.all([a.hop(30, ta, 1), b.hop(30, tb, 1)]); }
  }

  /** Отдых: машет зрителю, подпрыгивает. */
  private async rest(a: Actor, t: Token): Promise<void> {
    a.idle();
    for (let i = 0; i < 6 && a.owns(t); i++) {
      a.pose(i % 2 ? 'stand' : 'wave');
      await wait(this.kit.scene, 360);
    }
    if (a.owns(t)) { a.pose('joy'); await a.hop(30, t, 1); }
  }
}
