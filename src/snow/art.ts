import type { GroupCode } from '@/engine/types';
import { CELL } from '@/square/art';

/** Картинки поляны Снегурочек. Собирает их `tools/pack_snow.py`; пока работа не утверждена — заглушка. */
export const SNOW_ART = {
  mascots: {
    СР1: 'assets/snow/mascot-sr1.webp', СР2: 'assets/snow/mascot-sr2.webp', СР3: 'assets/snow/mascot-sr3.webp',
    СР5: 'assets/snow/mascot-sr5.webp', СР6: 'assets/snow/mascot-sr6.webp', СР9: 'assets/snow/mascot-sr9.webp',
  } satisfies Record<GroupCode, string>,
  sack: 'assets/snow/sack.webp',
  sweets: { image: 'assets/snow/sweets.webp', frames: 'assets/snow/sweets.json' },
  glade: 'assets/snow/glade.jpg',
  gladeSmall: 'assets/snow/glade-small.jpg',
  crown: 'assets/snow/crown.webp',
} as const;

/** Лист маскота поляны — та же клетка, что на площади: 4×2, ноги на линии 376. Фигура смотрит вправо. */
export const SNOW_CELL = CELL;

export const SNOW_POSE = { stand: 0, idle: 1, joy: 2, phew: 3, step: 4, dance: [5, 6, 7] } as const;

/** Мешок: 6 кадров в ряд, низ на нижней линии; кадр = SackStage (0…4), кадр 5 — пустой открытый (часть 3). */
export const SACK_CELL = { w: 256, h: 256 } as const;

export const snowArtPaths = (): string[] => [
  ...Object.values(SNOW_ART.mascots), SNOW_ART.sack, SNOW_ART.sweets.image, SNOW_ART.sweets.frames,
  SNOW_ART.glade, SNOW_ART.gladeSmall, SNOW_ART.crown,
];
