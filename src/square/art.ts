import type { GroupCode } from '@/engine/types';
import { FINALE_ROLES, type FinaleRole, type Look } from './finale/looks';

/** Все картинки площади. Собирает их `tools/pack.py`; код знает только эти пути. */
export const ART = {
  plaza: 'assets/plaza.jpg',
  /** лёгкий режим: площадь вдвое меньше по сторонам (на ноутбуке её и так показывают в 40–50 % размера) */
  plazaHalf: 'assets/plaza-half.jpg',
  tree: 'assets/tree.webp',
  toys: { image: 'assets/toys.webp', frames: 'assets/toys.json' },
  things: { image: 'assets/things.webp', frames: 'assets/things.json' },
  lead: 'assets/lead.webp',
  mascots: {
    СР1: 'assets/mascot-sr1.webp', СР2: 'assets/mascot-sr2.webp', СР3: 'assets/mascot-sr3.webp',
    СР5: 'assets/mascot-sr5.webp', СР6: 'assets/mascot-sr6.webp', СР9: 'assets/mascot-sr9.webp',
  } satisfies Record<GroupCode, string>,
} as const;

/** Клетка листа фигур: 4 в ряд, ноги на линии 376. */
export const CELL = { w: 288, h: 384, foot: 376, tall: 322 } as const;

/** Кадры листа маскота; у Гринча дальше идут его проделки. */
export const POSE = { run: [0, 1, 2, 3], stand: 4, box: 5, reach: 6, joy: 7 } as const;
export const GRINCH_POSE = { sneak: [8, 9], sack: 10, sorry: 11, sackStand: 12, crank: 13, blaster: 14, giggle: 15 } as const;
export const LEAD_POSE = { stand: 0, wave: 1, give: 2, joy: 3 } as const;

/** Финал (спека 14.8, 14.11): листы людей по фото — два образа на роль; дополнительные кадры Круэллы и маскотов. */
export { FINALE_ROLES, type FinaleRole, type Look };
/** Ещё трое людей (спека 15.1): менеджер по обучению, тренинг-менеджер, подборщик — один наряд, без выбора в админке. */
export type StaffRole = 'training' | 'trainer' | 'recruiter';
export const STAFF_ROLES: readonly StaffRole[] = ['training', 'trainer', 'recruiter'];
export const FINALE_ART = {
  people: (role: FinaleRole, look: Look) => `assets/finale/people-${role}-${look}.webp`,
  staff: (role: StaffRole) => `assets/finale/people-${role}.webp`,
  /** малыши шести групп (спека 15.2): ряд — группа в порядке GROUPS, 8 кадров `KID_POSE` */
  kids: 'assets/finale/kids.webp',
  leadExtra: 'assets/finale/lead-extra.webp',
  mascotExtra: {
    СР1: 'assets/finale/mascot-extra-sr1.webp', СР2: 'assets/finale/mascot-extra-sr2.webp', СР3: 'assets/finale/mascot-extra-sr3.webp',
    СР5: 'assets/finale/mascot-extra-sr5.webp', СР6: 'assets/finale/mascot-extra-sr6.webp', СР9: 'assets/finale/mascot-extra-sr9.webp',
  } satisfies Record<GroupCode, string>,
} as const;
/** Листы финала хранятся в половину клетки (144×192) и рисуются ×2: видеопамять финала 7 МБ вместо 29. */
export const FINALE_K = 2;
/** Лист человека 4×3: стоит, машет, радуется, поклон; шаг ×4; замах снежком, говорит, хлопает, смеётся. */
export const PEOPLE_POSE = { stand: 0, wave: 1, joy: 2, bow: 3, walk: [4, 5, 6, 7], throw: 8, talk: 9, clap: 10, laugh: 11 } as const;
/** Второй лист Круэллы 4×2: поклон, замах, говорит, хлопает; шаг ×4. */
export const LEAD_EXTRA_POSE = { bow: 0, throw: 1, talk: 2, clap: 3, walk: [4, 5, 6, 7] } as const;
/** Ряд маскота для финала: поклон, замах, говорит, хлопает. */
export const MASCOT_EXTRA_POSE = { bow: 0, throw: 1, talk: 2, clap: 3 } as const;

export const iconPath = (art: string) => `assets/icons/${art}.webp`;

/** Комнаты домиков (волна 2б) — картинки страницы (оверлей ТВ и страница РГ), не текстуры Phaser. */
export const ROOM_ART: Record<GroupCode, string> = {
  СР1: 'assets/room/room-sr1.webp', СР2: 'assets/room/room-sr2.webp', СР3: 'assets/room/room-sr3.webp',
  СР5: 'assets/room/room-sr5.webp', СР6: 'assets/room/room-sr6.webp', СР9: 'assets/room/room-sr9.webp',
};
/** Вещь комнаты в цвете `color` (0…4). */
export const thingArt = (code: number, color: number): string => `assets/room/thing-${code}-${color}.webp`;

/** Свиток облёта ёлки — картинки страницы (HUD), не текстуры Phaser. */
export const SCROLL_ART = { paper: 'assets/scroll-paper.webp', rod: 'assets/scroll-rod.webp' } as const;

export const artPaths = (): string[] => [
  ART.plaza, ART.plazaHalf, ART.tree, ART.toys.image, ART.toys.frames, ART.things.image, ART.things.frames, ART.lead, ...Object.values(ART.mascots),
  ...FINALE_ROLES.flatMap((r) => [FINALE_ART.people(r, 1), FINALE_ART.people(r, 2)]), ...STAFF_ROLES.map(FINALE_ART.staff), FINALE_ART.kids, FINALE_ART.leadExtra, ...Object.values(FINALE_ART.mascotExtra),
];
