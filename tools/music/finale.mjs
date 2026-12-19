// Музыка финала ёлки (спека финала, раздел 9): три отрывка «Щелкунчика» из свободных записей Wikimedia Commons
// (разрешение владельца на скачивание 19.12). Исходники — в work/music/ (вне git), в репозитории — только отрывки.
//   node tools/music/finale.mjs analyze <пьеса>                          — длина и громкость по 2 с
//   node tools/music/finale.mjs cut <пьеса> <начало, с> <длина, с> <вход, с> <затухание, с> — отрывок в public/assets/finale/music/
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { MPEGDecoder } from 'mpg123-decoder';
import { createMp3Encoder } from 'wasm-media-encoders';

/** Исходники (лицензии — на страницах файлов Commons). */
export const SOURCES = {
  sugarplum: { file: 'work/music/finale-sugarplum.mp3', commons: 'Dance of the Sugar Plum Fairy (ISRC USUAN1100625).mp3', license: 'Kevin MacLeod, CC BY 3.0' },
  trepak: { file: 'work/music/finale-trepak.wav', commons: 'Tchaikovsky - Nutcracker Suite - Russian Dance - Philip Milman - Lud and Schlatts Musical Emporium.wav', license: 'Philip Milman, CC BY 3.0' },
  'waltz-army': { file: 'work/music/finale-waltz-army.mp3', commons: "P.I. Tchaikovsky's Waltz of the Flowers Performed by The U.S. Army Band, c. 2019.mp3", license: 'оркестр Армии США, общественное достояние' },
  'waltz-airforce': { file: 'work/music/finale-waltz-airforce.mp3', commons: 'Waltz of the Flowers - Concert Band - United States Air Force Band.mp3', license: 'оркестр ВВС США, общественное достояние' },
};
const OUT_KBPS = 112;
/** Общая средняя громкость отрывков (RMS), как у песен поляны. */
const TARGET_RMS = 0.14;

/** WAV: PCM 16/24/32 бит или float 32. */
function decodeWav(buf) {
  let p = 12;
  let fmt = null;
  while (p + 8 <= buf.length) {
    const id = buf.toString('ascii', p, p + 4);
    const size = buf.readUInt32LE(p + 4);
    if (id === 'fmt ') fmt = { format: buf.readUInt16LE(p + 8), ch: buf.readUInt16LE(p + 10), sr: buf.readUInt32LE(p + 12), bits: buf.readUInt16LE(p + 22) };
    if (id === 'data') {
      const bytes = fmt.bits / 8;
      const n = Math.floor(size / (bytes * fmt.ch));
      const l = new Float32Array(n);
      const r = new Float32Array(n);
      const read = (o) => {
        if (fmt.format === 3) return buf.readFloatLE(o);
        if (fmt.bits === 16) return buf.readInt16LE(o) / 32768;
        if (fmt.bits === 24) return buf.readIntLE(o, 3) / 8388608;
        return buf.readInt32LE(o) / 2147483648;
      };
      for (let i = 0; i < n; i++) {
        const o = p + 8 + i * bytes * fmt.ch;
        l[i] = read(o);
        r[i] = fmt.ch > 1 ? read(o + bytes) : l[i];
      }
      return { l, r, sr: fmt.sr };
    }
    p += 8 + size + (size % 2);
  }
  throw new Error('WAV без данных');
}

async function decode(name) {
  const s = SOURCES[name];
  if (!s) throw new Error(`нет пьесы ${name}`);
  const buf = readFileSync(s.file);
  if (s.file.endsWith('.wav')) return decodeWav(buf);
  const d = new MPEGDecoder();
  await d.ready;
  const { channelData, sampleRate } = d.decode(new Uint8Array(buf));
  d.free();
  const [l, r = l] = channelData;
  return { l, r, sr: sampleRate };
}

async function analyze(name) {
  const { l, r, sr } = await decode(name);
  const step = 2 * sr;
  const rows = [];
  for (let a = 0; a < l.length; a += step) {
    let s = 0;
    const b = Math.min(l.length, a + step);
    for (let i = a; i < b; i++) s += (l[i] * l[i] + r[i] * r[i]) / 2;
    rows.push({ t: a / sr, v: Math.sqrt(s / (b - a)) });
  }
  const max = Math.max(...rows.map((x) => x.v));
  console.log(`${name}: ${(l.length / sr).toFixed(1)} с, ${sr} Гц`);
  console.log(rows.map((x) => `${x.t.toFixed(0).padStart(4)} с ${'█'.repeat(Math.round((x.v / max) * 40))}`).join('\n'));
}

async function cut(name, start, len, fadeIn, fadeOut) {
  const { l, r, sr } = await decode(name);
  const a = Math.max(0, Math.round(start * sr));
  const b = Math.min(l.length, Math.round((start + len) * sr));
  const L = l.slice(a, b);
  const R = r.slice(a, b);
  let sum = 0;
  let peak = 0;
  for (let i = 0; i < L.length; i++) {
    sum += (L[i] * L[i] + R[i] * R[i]) / 2;
    peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
  }
  const gain = Math.min(TARGET_RMS / Math.sqrt(sum / L.length), 0.95 / peak);
  const fi = Math.round(fadeIn * sr);
  const fo = Math.round(fadeOut * sr);
  for (let i = 0; i < L.length; i++) {
    let k = gain;
    if (i < fi) k *= i / fi;
    if (i > L.length - fo) k *= (L.length - i) / fo;
    L[i] *= k;
    R[i] *= k;
  }
  const enc = await createMp3Encoder();
  enc.configure({ sampleRate: sr, channels: 2, bitrate: OUT_KBPS });
  const parts = [];
  for (let i = 0; i < L.length; i += sr) parts.push(Uint8Array.from(enc.encode([L.subarray(i, i + sr), R.subarray(i, i + sr)])));
  parts.push(Uint8Array.from(enc.finalize()));
  const out = Buffer.concat(parts);
  mkdirSync('public/assets/finale/music', { recursive: true });
  const file = `public/assets/finale/music/${name.replace(/-(army|airforce)$/, '')}.mp3`;
  writeFileSync(file, out);
  console.log(`${file}: ${(out.length / 1024).toFixed(0)} КБ, ${(L.length / sr).toFixed(1)} с, усиление ×${gain.toFixed(2)}`);
}

const [mode, name, ...rest] = process.argv.slice(2);
if (mode === 'analyze') await analyze(name);
else if (mode === 'cut') await cut(name, ...rest.map(Number));
else console.log('node tools/music/finale.mjs analyze <пьеса> | cut <пьеса> <начало> <длина> <вход> <затухание>');
