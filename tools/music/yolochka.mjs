// «В лесу родилась ёлочка» для СР9 — своя запись (решение владельца 06.12: «синтезируй… пришлёшь файл»).
// Мелодия Л. Бекмана (1905, общественное достояние) по нотной записи Wikimedia Commons
// «File:В лесу родилась ёлочка (in F).svg» (PD-old-80): Фа мажор, 2/4, скрипичный ключ с 8 сверху — звучит октавой выше.
// Слов нет. Синтез без сэмплов, детерминированный (свой генератор шума): колокольчик, челеста, пэд, бас, бубенцы,
// ревербератор. Петля — 72 доли (36 тактов 2/4): целые такты и в счёте по 12 долям, как у остальных отрывков.
//   node tools/music/yolochka.mjs  →  public/assets/snow/music/sr9.mp3
import { mkdirSync, writeFileSync } from 'node:fs';
import { createMp3Encoder } from 'wasm-media-encoders';

const SR = 44100;
const BPM = 116;
const BEAT = 60 / BPM;
const E = BEAT / 2; // восьмая
const PRE = 0.25; // тишина до петли: вход кодировщика
const TAIL = 0.4;
const LOOP_BEATS = 72;
const LOOP = LOOP_BEATS * BEAT;
const TARGET_RMS = 0.14;

// ноты: имя → MIDI
const NOTE = { C4: 60, D4: 62, E4: 64, F4: 65, G4: 67, A4: 69, Bb4: 70, C5: 72, D5: 74 };
const hz = (m) => 440 * 2 ** ((m - 69) / 12);

/** Мелодия по нотам (восьмыми): затакт, такты 1–4, повтор 5–8 с первой и второй концовкой. */
const n = (name, eighths = 1) => ({ m: NOTE[name] + 12, d: eighths });
const PICKUP = [n('C4')];
const A1 = [n('A4'), n('A4'), n('G4'), n('A4'), n('F4'), n('C4'), n('C4'), n('C4'), n('A4'), n('A4'), n('G4'), n('D5'), n('C5', 3), n('C5')];
const B = [n('D4'), n('D4'), n('Bb4'), n('Bb4'), n('A4'), n('G4'), n('F4'), n('C4'), n('A4'), n('A4'), n('G4'), n('A4')];
const VOLTA1 = [n('F4', 3), n('C5')];
const VOLTA2 = [n('F4', 2), { m: null, d: 2 }];
/** Песня целиком — 12 тактов без затакта (затакт — в последней восьмой предыдущего такта). */
const SONG = [...A1, ...B, ...VOLTA1, ...B, ...VOLTA2];

/** Аккорды по тактам песни (корень, лад): | F | F | F Bb | F | Bb | F C7 | F C7 | F | Bb | F C7 | F C7 | F | */
const F = [53, 'maj'];
const Bb = [58, 'maj'];
const C7 = [48, '7'];
const SONG_CHORDS = [[F], [F], [F, Bb], [F], [Bb], [F, C7], [F, C7], [F], [Bb], [F, C7], [F, C7], [F]];
const chordNotes = ([root, kind]) => (kind === '7' ? [root, root + 4, root + 7, root + 10] : [root, root + 4, root + 7]);

// ---------- инструменты (пишут в стерео-буфер) ----------
const len = Math.ceil((PRE + LOOP + TAIL) * SR);
const L = new Float32Array(len);
const R = new Float32Array(len);
let seed = 0x5eed;
const rnd = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const at = (t) => Math.round((PRE + t) * SR);
function add(i, v, pan) {
  if (i < 0 || i >= len) return;
  L[i] += v * (1 - pan) ;
  R[i] += v * (1 + pan);
}

/** Колокольчик: FM с неровным отношением, яркий удар и долгое затухание. */
function bell(t, m, vel, pan = 0) {
  const f = hz(m);
  const n0 = at(t);
  const dur = Math.round(1.6 * SR);
  for (let k = 0; k < dur; k++) {
    const s = k / SR;
    const env = Math.min(1, s / 0.002) * Math.exp(-s * 2.6);
    const idx = 2.2 * Math.exp(-s * 6) + 0.4;
    const v = Math.sin(2 * Math.PI * f * s + idx * Math.sin(2 * Math.PI * f * 3.5 * s)) + 0.25 * Math.sin(2 * Math.PI * f * 2 * s) * Math.exp(-s * 5);
    add(n0 + k, v * env * vel, pan);
  }
}

/** Челеста: почти чистый тон с октавным обертоном, короче колокольчика. */
function celesta(t, m, vel, pan = 0) {
  const f = hz(m);
  const n0 = at(t);
  const dur = Math.round(0.9 * SR);
  for (let k = 0; k < dur; k++) {
    const s = k / SR;
    const env = Math.min(1, s / 0.003) * Math.exp(-s * 4.5);
    const v = Math.sin(2 * Math.PI * f * s + 0.6 * Math.sin(2 * Math.PI * f * s)) + 0.3 * Math.sin(2 * Math.PI * f * 4 * s) * Math.exp(-s * 9);
    add(n0 + k, v * env * vel, pan);
  }
}

/** Пэд: три расстроенные пилы через мягкий фильтр, медленная атака. */
function pad(t, dur, m, vel, pan) {
  const n0 = at(t);
  const nd = Math.round((dur + 0.4) * SR);
  const cents = [-7, 0, 7];
  const ph = [rnd(), rnd(), rnd()];
  let lp = 0;
  const a = 1 - Math.exp((-2 * Math.PI * 1400) / SR);
  for (let k = 0; k < nd; k++) {
    const s = k / SR;
    const env = Math.min(1, s / 0.35) * (s > dur ? Math.exp(-(s - dur) * 8) : 1);
    let v = 0;
    for (let j = 0; j < 3; j++) {
      const f = hz(m) * 2 ** (cents[j] / 1200);
      v += ((ph[j] + f * s) % 1) * 2 - 1;
    }
    lp += a * (v / 3 - lp);
    add(n0 + k, lp * env * vel, pan);
  }
}

/** Щипковый бас: синус с октавой, быстрое затухание. */
function bass(t, m, vel) {
  const f = hz(m);
  const n0 = at(t);
  const dur = Math.round(0.5 * SR);
  for (let k = 0; k < dur; k++) {
    const s = k / SR;
    const env = Math.min(1, s / 0.004) * Math.exp(-s * 6);
    add(n0 + k, (Math.sin(2 * Math.PI * f * s) + 0.35 * Math.sin(4 * Math.PI * f * s)) * env * vel, 0);
  }
}

/** Бубенцы: шум, высокий фильтр, короткий звон, несколько бубенчиков вразнобой. */
function jingle(t, vel) {
  for (let b = 0; b < 3; b++) {
    const n0 = at(t + b * 0.007 + rnd() * 0.004);
    const dur = Math.round(0.09 * SR);
    let prev = 0;
    const pan = (rnd() - 0.5) * 0.8;
    for (let k = 0; k < dur; k++) {
      const s = k / SR;
      const x = rnd() * 2 - 1;
      const hp = x - prev;
      prev = x;
      const ring = 0.5 + 0.5 * Math.sin(2 * Math.PI * (6200 + b * 900) * s);
      add(n0 + k, hp * ring * Math.exp(-s * 45) * vel, pan);
    }
  }
}

// ---------- партитура ----------
const BAR = 2 * BEAT;
const INTRO = 2;
const INTERLUDE = 2;
const songStart1 = INTRO * BAR;
const songStart2 = songStart1 + 12 * BAR + INTERLUDE * BAR;
const tagStart = songStart2 + 12 * BAR;
const TAG = 36 - INTRO - 12 - INTERLUDE - 12; // 8 тактов: вторая половина ещё раз и аккорды
if (TAG !== 8) throw new Error('форма не 36 тактов');

function melody(t0, notes, voice, vel, harmony = false) {
  let t = t0;
  for (const x of notes) {
    if (x.m !== null) {
      voice(t, x.m, vel, -0.15);
      // подголосок терцией ниже по ладу Фа мажора: под A и D — большая (F, Bb), под остальными — малая
      if (harmony) celesta(t, x.m - ([9, 2].includes(x.m % 12) ? 4 : 3), vel * 0.45, 0.35);
    }
    t += x.d * E;
  }
  return t;
}

function chords(t0, list, vel) {
  list.forEach((halves, bar) => {
    halves.forEach((c, h) => {
      const t = t0 + bar * BAR + (h * BAR) / halves.length;
      const d = BAR / halves.length;
      for (const m of chordNotes(c)) pad(t, d, m + 12, vel / 3, (m % 3) * 0.2 - 0.2);
      const root = c[0] - 12;
      bass(t, root, 0.55);
      if (halves.length === 1) bass(t + BEAT, root + 7, 0.4);
    });
  });
}

function jingles(t0, bars, vel) {
  for (let i = 0; i < bars * 4; i++) jingle(t0 + i * E, i % 2 ? vel : vel * 0.55);
}

// вступление: аккорд и бубенцы, затакт мелодии — в последней восьмой
chords(0, [[F], [C7]], 0.5);
jingles(0, INTRO, 0.18);
melody(songStart1 - E, PICKUP, bell, 0.32);
// песня: колокольчик, аккорды, бубенцы
melody(songStart1, SONG, bell, 0.32);
chords(songStart1, SONG_CHORDS, 0.5);
jingles(songStart1, 12, 0.16);
// проигрыш
chords(songStart1 + 12 * BAR, [[Bb], [C7]], 0.5);
jingles(songStart1 + 12 * BAR, INTERLUDE, 0.2);
melody(songStart2 - E, PICKUP, celesta, 0.36);
// второй раз — челеста с подголоском и колокольчик октавой выше
melody(songStart2, SONG, celesta, 0.36, true);
melody(songStart2, SONG.map((x) => ({ ...x, m: x.m === null ? null : x.m + 12 })), bell, 0.12);
chords(songStart2, SONG_CHORDS, 0.55);
jingles(songStart2, 12, 0.2);
// концовка петли: «зимой и летом… зелёная была» ещё раз, затем аккорды F — C7 — к началу
const tagSong = [...B, ...VOLTA2];
melody(tagStart, tagSong, bell, 0.3);
chords(tagStart, [[Bb], [F, C7], [F, C7], [F], [F], [Bb], [F], [C7]], 0.5);
jingles(tagStart, TAG, 0.18);

// ---------- ревербератор (Шрёдер: 4 гребёнки + 2 всепропускающих) ----------
function reverb(x, wet) {
  const combs = [1557, 1617, 1491, 1422].map((d) => ({ d, buf: new Float32Array(d), i: 0 }));
  const aps = [225, 556].map((d) => ({ d, buf: new Float32Array(d), i: 0 }));
  const out = new Float32Array(x.length);
  for (let k = 0; k < x.length; k++) {
    let s = 0;
    for (const c of combs) {
      const y = c.buf[c.i];
      c.buf[c.i] = x[k] + y * 0.78;
      c.i = (c.i + 1) % c.d;
      s += y;
    }
    s /= 4;
    for (const a of aps) {
      const y = a.buf[a.i];
      const v = -s * 0.5 + y;
      a.buf[a.i] = s + y * 0.5;
      a.i = (a.i + 1) % a.d;
      s = v;
    }
    out[k] = x[k] + s * wet;
  }
  return out;
}
const OL = reverb(L, 0.32);
const OR = reverb(R, 0.32);

// громкость как у остальных отрывков
let sum = 0;
let peak = 0;
for (let k = 0; k < len; k++) {
  sum += (OL[k] * OL[k] + OR[k] * OR[k]) / 2;
  peak = Math.max(peak, Math.abs(OL[k]), Math.abs(OR[k]));
}
const gain = Math.min(TARGET_RMS / Math.sqrt(sum / len), 0.95 / peak);
const fade = Math.round(0.03 * SR);
for (let k = 0; k < len; k++) {
  const edge = Math.min(1, (len - 1 - k) / fade);
  OL[k] *= gain * edge;
  OR[k] *= gain * edge;
}

const enc = await createMp3Encoder();
enc.configure({ sampleRate: SR, channels: 2, bitrate: 112 });
const parts = [];
for (let i = 0; i < len; i += SR) parts.push(Uint8Array.from(enc.encode([OL.subarray(i, i + SR), OR.subarray(i, i + SR)])));
parts.push(Uint8Array.from(enc.finalize()));
const out = Buffer.concat(parts);
mkdirSync('public/assets/snow/music', { recursive: true });
writeFileSync('public/assets/snow/music/sr9.mp3', out);
console.log(`sr9.mp3: ${(out.length / 1024).toFixed(0)} КБ, темп ${BPM}, петля ${PRE.toFixed(3)}…${(PRE + LOOP).toFixed(3)} с, усиление ×${gain.toFixed(2)}`);
