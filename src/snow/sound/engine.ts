import type { GroupCode } from '@/engine/types';
import { TRACKS } from './tracks';

/** Что сцена поляны просит у звука. Выключенный звук помнит, какая песня идёт, но молчит. */
export interface SnowSound {
  /** Песня группы с начала падения: `startedAt` — `performance.now()` в ту минуту, песня вступает с нужного места. */
  song(g: GroupCode, startedAt: number): void;
  stop(fadeMs: number): void;
  /** «Фух!» — нисходящие колокольчики ≈2 с. */
  phew(): void;
  /** Тишина за 0,2 с (свёрнуто, вкладка скрыта, поляна вне экрана) и обратно. */
  hush(on: boolean): void;
}

export interface SoundEngine extends SnowSound {
  readonly on: boolean;
  /** Кнопка «Звук»: нажатие — то самое первое действие, после которого браузер разрешает звук. */
  setOn(on: boolean): void;
}

/** Для проверок в браузере: создан ли движок, что играет, какие отрывки скачаны. */
interface Probe {
  created: boolean;
  state: string;
  playing: { group: GroupCode; offset: number } | null;
  fetched: string[];
  /** Сколько источников песни запущено и ещё не остановлено (в тишине должно быть 0). */
  live: number;
}

/** Общий уровень (спека: умеренная громкость, ручки нет). */
const MASTER = 0.35;
const HUSH_S = 0.2;

/**
 * Звук поляны на WebAudio: отрывки песен (`TRACKS`) по кругу между `loopStart` и `loopEnd`, синтез «Фух!».
 * `AudioContext` не создаётся, пока звук выключен; отрывок скачивается, только когда он нужен при включённом звуке.
 * `on` — запомненный выбор: если звук был включён, движок создастся при первой песне и заиграет после первого
 * действия на странице (так требует браузер).
 */
export function createSoundEngine(base: string, initiallyOn = false): SoundEngine {
  let on = initiallyOn;
  let ctx: AudioContext | null = null;
  let bus: GainNode | null = null;
  let hushed = false;
  const buffers = new Map<GroupCode, Promise<AudioBuffer | null>>();
  let song: { g: GroupCode; startedAt: number; src: AudioBufferSourceNode | null; gain: GainNode | null } | null = null;
  const probe: Probe = { created: false, state: 'none', playing: null, fetched: [], live: 0 };
  (window as unknown as { __snowAudio?: Probe }).__snowAudio = probe;

  function audio(): AudioContext {
    if (ctx) return ctx;
    ctx = new AudioContext();
    const master = ctx.createGain();
    master.gain.value = MASTER;
    master.connect(ctx.destination);
    bus = ctx.createGain();
    bus.gain.value = hushed ? 0 : 1;
    bus.connect(master);
    probe.created = true;
    ctx.addEventListener('statechange', () => (probe.state = ctx!.state));
    probe.state = ctx.state;
    if (ctx.state === 'suspended' && !hushed) {
      // звук включён с прошлого раза: браузер даст играть после первого действия на странице
      const wake = () => {
        if (!hushed) void ctx?.resume();
      };
      addEventListener('pointerdown', wake, { once: true });
      addEventListener('keydown', wake, { once: true });
    }
    return ctx;
  }

  function buffer(g: GroupCode): Promise<AudioBuffer | null> {
    let p = buffers.get(g);
    if (!p) {
      const url = base + TRACKS[g].file;
      probe.fetched.push(TRACKS[g].file);
      p = fetch(url)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
        .then((b) => audio().decodeAudioData(b))
        .catch(() => {
          buffers.delete(g); // сеть мигнула — в следующий раз попробуем снова
          return null;
        });
      buffers.set(g, p);
    }
    return p;
  }

  function fadeOut(node: { src: AudioBufferSourceNode | null; gain: GainNode | null }, ms: number): void {
    if (!ctx || !node.src || !node.gain) return;
    const t = ctx.currentTime;
    node.gain.gain.cancelScheduledValues(t);
    node.gain.gain.setValueAtTime(node.gain.gain.value, t);
    node.gain.gain.linearRampToValueAtTime(0, t + ms / 1000);
    node.src.stop(t + ms / 1000 + 0.02);
    probe.live--;
    node.src = null;
    node.gain = null;
  }

  /** Запустить идущую песню с нужного места: скачать при необходимости, вступить, если она всё ещё та же. В тишине — нет. */
  function start(): void {
    const s = song;
    if (!s || !on || s.src || hushed) return;
    void buffer(s.g).then((buf) => {
      if (!buf || song !== s || !on || s.src || hushed) return;
      const c = audio();
      const t = TRACKS[s.g];
      const loop = t.loopEnd - t.loopStart;
      const elapsed = Math.max(0, (performance.now() - s.startedAt) / 1000);
      const offset = t.loopStart + (elapsed % loop);
      const src = c.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.loopStart = t.loopStart;
      src.loopEnd = t.loopEnd;
      const gain = c.createGain();
      gain.gain.setValueAtTime(0, c.currentTime);
      gain.gain.linearRampToValueAtTime(1, c.currentTime + 0.06);
      src.connect(gain).connect(bus!);
      src.start(0, offset);
      probe.live++;
      s.src = src;
      s.gain = gain;
      probe.playing = { group: s.g, offset: offset - t.loopStart };
    });
  }

  function bellTone(c: AudioContext, at: number, f: number, vel: number): void {
    const o = c.createOscillator();
    const m = c.createOscillator();
    const mg = c.createGain();
    const g = c.createGain();
    o.frequency.value = f;
    m.frequency.value = f * 3.5;
    mg.gain.setValueAtTime(f * 1.6, at);
    mg.gain.exponentialRampToValueAtTime(f * 0.2, at + 0.6);
    m.connect(mg).connect(o.frequency);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(vel, at + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, at + 1.4);
    o.connect(g).connect(bus!);
    o.start(at);
    m.start(at);
    o.stop(at + 1.5);
    m.stop(at + 1.5);
  }

  return {
    get on() {
      return on;
    },
    setOn(v) {
      on = v;
      if (v) {
        const c = audio();
        if (!hushed) void c.resume();
        start();
      } else if (song) {
        fadeOut(song, 200);
        probe.playing = null;
      }
    },
    song(g, startedAt) {
      if (song) fadeOut(song, 120);
      song = { g, startedAt, src: null, gain: null };
      probe.playing = null;
      start();
    },
    stop(fadeMs) {
      if (song) fadeOut(song, fadeMs);
      song = null;
      probe.playing = null;
    },
    phew() {
      if (!on || hushed) return;
      const c = audio();
      const t0 = c.currentTime + 0.02;
      // нисходящие колокольчики: до — ля — фа — ре — до
      [1047, 880, 698, 587, 523].forEach((f, i) => bellTone(c, t0 + i * 0.28, f, 0.5 - i * 0.05));
    },
    hush(v) {
      if (hushed === v) return;
      hushed = v;
      if (v && song?.src) {
        // песня гаснет вместе с общим уровнем и останавливается: потом вступит с нужного места, а не с места паузы
        fadeOut(song, HUSH_S * 1000);
        probe.playing = null;
      }
      // после всех слушателей того же события: сцена могла как раз закончить крупный план (вкладку вернули, раскрыли)
      if (!v) setTimeout(start, 0);
      if (!ctx || !bus) return;
      const t = ctx.currentTime;
      bus.gain.cancelScheduledValues(t);
      bus.gain.setValueAtTime(bus.gain.value, t);
      bus.gain.linearRampToValueAtTime(v ? 0 : 1, t + HUSH_S);
      if (v) {
        const c = ctx;
        setTimeout(() => {
          if (hushed) void c.suspend();
        }, HUSH_S * 1000 + 50);
      } else if (on) void ctx.resume();
    },
  };
}
