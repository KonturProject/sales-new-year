import { FINALE_TRACKS, type MusicNo } from './finale/music';

/** Музыка церемонии финала: какой отрывок звучит сейчас; выключенный звук помнит отрывок, но молчит. */
export interface FinaleMusic {
  readonly on: boolean;
  /** Кнопка «Звук»: нажатие — то самое действие на странице, после которого браузер разрешает звук. */
  setOn(on: boolean): void;
  /** Отрывок шага церемонии; тот же, что звучит, — ничего; другой — смена с наплывом 1,5 с. */
  cue(n: MusicNo): void;
  /** Тишина с затуханием (отмена финала). */
  stop(fadeMs: number): void;
}

/** Для проверок в браузере: создан ли звук, какие отрывки скачаны, что звучит. */
interface Probe { created: boolean; fetched: string[]; playing: MusicNo | null }

/** Общий уровень: умеренно, ручки нет (как у поляны). */
const MASTER = 0.35;
const CROSS_S = 1.5;

/**
 * Музыка финала на WebAudio (спека финала, раздел 9). `AudioContext` не создаётся, пока звук выключен; отрывок
 * скачивается, только когда он нужен при включённом звуке. Включили посреди церемонии — нынешний отрывок вступает с того
 * места, где он был бы. Звук был включён до перезагрузки — заиграет после первого действия на странице (так требует браузер).
 */
export function createFinaleMusic(base: string, initiallyOn = false): FinaleMusic {
  let on = initiallyOn;
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  const buffers = new Map<MusicNo, Promise<AudioBuffer | null>>();
  let current: { n: MusicNo; at: number } | null = null;
  let voice: { n: MusicNo; src: AudioBufferSourceNode; gain: GainNode } | null = null;
  const probe: Probe = { created: false, fetched: [], playing: null };
  (window as unknown as { __finaleAudio?: Probe }).__finaleAudio = probe;

  function audio(): AudioContext {
    if (ctx) return ctx;
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = MASTER;
    master.connect(ctx.destination);
    probe.created = true;
    if (ctx.state === 'suspended') {
      const wake = () => void ctx?.resume();
      addEventListener('pointerdown', wake, { once: true });
      addEventListener('keydown', wake, { once: true });
    }
    return ctx;
  }

  function buffer(n: MusicNo): Promise<AudioBuffer | null> {
    let p = buffers.get(n);
    if (!p) {
      probe.fetched.push(FINALE_TRACKS[n].file);
      p = fetch(base + FINALE_TRACKS[n].file)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
        .then((b) => audio().decodeAudioData(b))
        .catch(() => {
          buffers.delete(n); // нет сети — следующая смена попробует снова; церемония идёт молча
          return null;
        });
      buffers.set(n, p);
    }
    return p;
  }

  function fadeOut(fadeS: number): void {
    if (!voice || !ctx) return;
    const v = voice;
    voice = null;
    probe.playing = null;
    const t = ctx.currentTime;
    v.gain.gain.cancelScheduledValues(t);
    v.gain.gain.setValueAtTime(v.gain.gain.value, t);
    v.gain.gain.linearRampToValueAtTime(0, t + fadeS);
    v.src.stop(t + fadeS + 0.05);
  }

  async function play(n: MusicNo, offsetS: number): Promise<void> {
    const want = current;
    const b = await buffer(n);
    // пока качали — сменили отрывок, выключили звук или отрывок уже кончился
    if (!b || !on || current !== want || offsetS >= b.duration) return;
    const c = audio();
    fadeOut(CROSS_S);
    const gain = c.createGain();
    gain.connect(master!);
    const src = c.createBufferSource();
    src.buffer = b;
    src.connect(gain);
    const t = c.currentTime;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(1, t + (offsetS > 0 ? 0.6 : CROSS_S));
    src.start(t, offsetS);
    voice = { n, src, gain };
    probe.playing = n;
    src.onended = () => { if (voice?.src === src) { voice = null; probe.playing = null; } };
  }

  return {
    get on() { return on; },
    setOn(next) {
      on = next;
      if (on) {
        void audio().resume();
        if (current) void play(current.n, (performance.now() - current.at) / 1000);
      } else fadeOut(0.3);
    },
    cue(n) {
      if (current?.n === n) return;
      current = { n, at: performance.now() };
      if (on) void play(n, 0);
    },
    stop(fadeMs) {
      current = null;
      fadeOut(fadeMs / 1000);
    },
  };
}

/** Без звука (проверки, страница без кнопки). */
export const silentMusic: FinaleMusic = { on: false, setOn: () => {}, cue: () => {}, stop: () => {} };
