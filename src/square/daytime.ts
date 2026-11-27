/** Облик суток: цвет, на который умножается сцена, и сила света окон и фонарей. */
export interface Sky {
  color: number;
  halo: number;
}

/** Светлого дня нет: «день» — те же сумерки, что утром, чуть светлее (спека 3). */
export const SKY = {
  ночь: { color: 0x7f83d6, halo: 1 },
  утро: { color: 0xe9efff, halo: 0.2 },
  день: { color: 0xf4f6ff, halo: 0.12 },
  закат: { color: 0xffd2b4, halo: 0.5 },
  вечер: { color: 0xd2cff5, halo: 0.75 },
} as const satisfies Record<string, Sky>;

/** Начала отрезков суток по Москве; переход к следующему облику идёт 20 минут от начала. */
const SPANS: [number, Sky][] = [
  [7 * 60, SKY.утро],
  [10 * 60, SKY.день],
  [15 * 60, SKY.закат],
  [16 * 60 + 30, SKY.вечер],
  [21 * 60, SKY.ночь],
];
const FADE_MIN = 20;

const mix = (a: number, b: number, t: number) => {
  const ch = (shift: number) => Math.round(((a >> shift) & 255) + (((b >> shift) & 255) - ((a >> shift) & 255)) * t);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
};

/** Облик на время `hh:mm`: внутри отрезка — его, первые 20 минут отрезка — плавный переход от прежнего. */
export function skyAt(hhmm: string): Sky {
  const [h, m] = hhmm.split(':').map(Number);
  const now = (h ?? 0) * 60 + (m ?? 0);
  // ищем последний начавшийся отрезок; до 07:00 — ночь (начавшаяся вчера в 21:00)
  let i = SPANS.length - 1;
  for (let k = 0; k < SPANS.length; k++) if (now >= SPANS[k]![0]) i = k;
  const startedYesterday = now < SPANS[0]![0];
  const [start, sky] = SPANS[i]!;
  const since = startedYesterday ? now + 24 * 60 - start : now - start;
  if (since >= FADE_MIN) return sky;
  const from = SPANS[(i + SPANS.length - 1) % SPANS.length]![1];
  const t = since / FADE_MIN;
  if (t === 0) return from;
  return { color: mix(from.color, sky.color, t), halo: from.halo + (sky.halo - from.halo) * t };
}
