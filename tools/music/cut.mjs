// Отрывки песен Снегурочек из свободных записей Wikimedia Commons (выбор владельца 06.12, спека части 4, раздел 8).
//   node tools/music/cut.mjs analyze <группа>                 — скачать в work/music/, темп, сетка долей, громкость по тактам
//   node tools/music/cut.mjs cut <группа> <начало, с> <долей> [темп] — вырезать петлю, сжать в public/assets/snow/music/
// Долей в петле — кратно 12: целые такты и в 3/4 (We Wish You, «Щедрик»), и в 4/4.
// Исходники в git не идут (work/ в .gitignore); в репозитории — только отрывки.
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { MPEGDecoder } from 'mpg123-decoder';
import { createMp3Encoder } from 'wasm-media-encoders';

const COMMONS = 'https://upload.wikimedia.org/wikipedia/commons/';
/** Файлы Commons по группам (лицензии — на страницах файлов; MacLeod — CC BY 3.0, ВВС США — общественное достояние). */
export const SOURCES = {
  'СР1': { path: '4/4d/', name: 'Jingle Bells (ISRC USUAN1100187).mp3' },
  'СР2': { path: 'a/a6/', name: 'We Wish you a Merry Christmas (ISRC USUAN1100369).mp3' },
  'СР3': { path: '6/64/', name: 'Deck the Halls B (ISRC USUAN1100368).mp3' },
  'СР5': { path: '3/32/', name: 'Carol of the Bells - Concert Band - United States Air Force Band of the Rockies.mp3' },
  'СР6': { path: '5/5a/', name: 'Oh Christmas Tree - Raptor - United States Air Force Heartland of America Band.mp3' },
};
const OUT_KBPS = 112;
/** Запас до и после петли: начало песни при входе с места и мягкий край. */
const PAD_BEFORE = 0.25;
const PAD_AFTER = 0.4;
const EDGE_FADE = 0.03;
/** Общая средняя громкость отрывков (RMS). */
const TARGET_RMS = 0.14;

const slug = (g) => `sr${g.slice(2)}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function source(g) {
  const s = SOURCES[g];
  if (!s) throw new Error(`нет источника для ${g}`);
  mkdirSync('work/music', { recursive: true });
  const file = `work/music/${slug(g)}-source.mp3`;
  if (existsSync(file) && statSync(file).size > 100_000) return readFileSync(file);
  const url = COMMONS + s.path + encodeURIComponent(s.name.replaceAll(' ', '_'));
  for (let i = 0; i < 8; i++) {
    const r = await fetch(url, { headers: { 'user-agent': 'snow-game-research/1.0' } });
    if (r.status === 429) {
      await sleep(15000 * (i + 1));
      continue;
    }
    if (!r.ok) throw new Error(`${g}: HTTP ${r.status}`);
    const buf = Buffer.from(await r.arrayBuffer());
    writeFileSync(file, buf);
    return buf;
  }
  throw new Error(`${g}: Commons отвечает 429`);
}

async function decode(buf) {
  const d = new MPEGDecoder();
  await d.ready;
  const { channelData, sampleRate } = d.decode(new Uint8Array(buf));
  d.free();
  const [l, r = l] = channelData;
  return { l, r, sr: sampleRate };
}

/** Огибающая атак: положительный прирост энергии в окнах по 10 мс. */
function onsets(l, r, sr) {
  const hop = Math.round(sr / 100);
  const n = Math.floor(l.length / hop);
  const e = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let j = i * hop; j < (i + 1) * hop; j++) {
      const m = (l[j] + r[j]) / 2;
      s += m * m;
    }
    e[i] = Math.sqrt(s / hop);
  }
  const o = new Float32Array(n);
  for (let i = 1; i < n; i++) o[i] = Math.max(0, e[i] - e[i - 1]);
  return { o, e, hop };
}

/** Темп по автокорреляции огибающей (60–180, предпочтение 90–150) и фаза долей. */
function tempo(o) {
  let best = { bpm: 0, score: -1 };
  for (let bpm = 60; bpm <= 180; bpm += 0.25) {
    const lag = 6000 / bpm; // в окнах по 10 мс
    let s = 0;
    for (let i = 0; i + 4 * lag < o.length; i++) {
      const k = Math.round(i + lag);
      const k2 = Math.round(i + 2 * lag);
      s += o[i] * (o[k] + 0.5 * o[k2]);
    }
    const w = bpm >= 90 && bpm <= 150 ? 1 : 0.85;
    if (s * w > best.score) best = { bpm, score: s * w };
  }
  const lag = 6000 / best.bpm;
  let phase = 0;
  let ps = -1;
  for (let p = 0; p < lag; p++) {
    let s = 0;
    for (let t = p; t < o.length; t += lag) s += o[Math.round(t)] ?? 0;
    if (s > ps) {
      ps = s;
      phase = p;
    }
  }
  return { bpm: best.bpm, phase: phase / 100 };
}

async function analyze(g) {
  const { l, r, sr } = await decode(await source(g));
  const { o, e } = onsets(l, r, sr);
  const { bpm, phase } = tempo(o);
  const beat = 60 / bpm;
  console.log(`${g}: длина ${(l.length / sr).toFixed(1)} с, ${sr} Гц, темп ≈ ${bpm}, первая доля ${phase.toFixed(2)} с`);
  const bars = [];
  for (let t = phase; t + 4 * beat < l.length / sr; t += 4 * beat) {
    let s = 0;
    const a = Math.floor(t * 100);
    const b = Math.floor((t + 4 * beat) * 100);
    for (let i = a; i < b; i++) s += e[i];
    bars.push({ t, v: s / (b - a) });
  }
  const max = Math.max(...bars.map((b) => b.v));
  console.log(bars.map((b, i) => `${String(i).padStart(3)} ${b.t.toFixed(2).padStart(7)} с ${'█'.repeat(Math.round((b.v / max) * 30))}`).join('\n'));
}

async function cut(g, start, beats, bpmArg) {
  const { l, r, sr } = await decode(await source(g));
  const bpm = bpmArg ?? tempo(onsets(l, r, sr).o).bpm;
  if (beats % 12) throw new Error('долей в петле — кратно 12');
  const len = (beats * 60) / bpm;
  const a = Math.max(0, Math.round((start - PAD_BEFORE) * sr));
  const b = Math.min(l.length, Math.round((start + len + PAD_AFTER) * sr));
  const L = l.slice(a, b);
  const R = r.slice(a, b);
  // громкость как у соседей: средняя мощность к общей цели, без перегруза пиков
  let sum = 0;
  let peak = 0;
  for (let i = 0; i < L.length; i++) {
    sum += (L[i] * L[i] + R[i] * R[i]) / 2;
    peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
  }
  const gain = Math.min(TARGET_RMS / Math.sqrt(sum / L.length), 0.95 / peak);
  for (let i = 0; i < L.length; i++) {
    L[i] *= gain;
    R[i] *= gain;
  }
  const fade = Math.round(EDGE_FADE * sr);
  for (let i = 0; i < fade; i++) {
    const k = i / fade;
    L[i] *= k; R[i] *= k;
    L[L.length - 1 - i] *= k; R[R.length - 1 - i] *= k;
  }
  const enc = await createMp3Encoder();
  enc.configure({ sampleRate: sr, channels: 2, bitrate: OUT_KBPS });
  const parts = [];
  for (let i = 0; i < L.length; i += sr) parts.push(Uint8Array.from(enc.encode([L.subarray(i, i + sr), R.subarray(i, i + sr)])));
  parts.push(Uint8Array.from(enc.finalize()));
  const out = Buffer.concat(parts);
  mkdirSync('public/assets/snow/music', { recursive: true });
  const file = `assets/snow/music/${slug(g)}.mp3`;
  writeFileSync(`public/${file}`, out);
  const loopStart = (start * sr - a) / sr;
  console.log(`${file}: ${(out.length / 1024).toFixed(0)} КБ, петля ${len.toFixed(2)} с, усиление ×${gain.toFixed(2)}`);
  console.log(`  '${g}': { file: '${file}', bpm: ${bpm}, loopStart: ${loopStart.toFixed(3)}, loopEnd: ${(loopStart + len).toFixed(3)}, … },`);
}

const [mode, g, ...rest] = process.argv.slice(2);
if (mode === 'analyze') await analyze(g);
else if (mode === 'cut') await cut(g, Number(rest[0]), Number(rest[1]), rest[2] ? Number(rest[2]) : undefined);
else console.log('node tools/music/cut.mjs analyze <группа> | cut <группа> <начало, с> <долей> [темп]');
