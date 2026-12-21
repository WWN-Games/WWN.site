/* ============================================================================
   WWN — Zod-схемы данных.
   Один источник правды: коллекции Astro (src/content.config.ts) и тесты.
   Текст без EN-перевода нормализуется в { ru, en: ru } на границе данных.
   ============================================================================ */

import { z } from "astro/zod";

import { SECTION_ICONS, TAG_GROUPS, UNLOAD_OPTIONS } from "./content-constants.ts";

/** Локализованный текст: EN обязателен для потребителей, но в JSON может отсутствовать. */
const text = z
  .object({ ru: z.string().min(1), en: z.string().min(1).optional() })
  .transform((value) => ({ ru: value.ru, en: value.en ?? value.ru }));

export type Text = { ru: string; en: string };

/** Локализованный текст, который можно оставить пустым (например, подпись скриншота). */
const optionalText = z
  .object({ ru: z.string().optional(), en: z.string().optional() })
  .default({})
  .transform((value) => {
    const ru = value.ru?.trim() ?? "";
    const en = value.en?.trim() ?? "";
    return { ru: ru || en, en: en || ru };
  });

const dateString = z.preprocess(
  (value) => (value instanceof Date ? value.toISOString().slice(0, 10) : value),
  z.iso.date(),
);

export const wikiSchema = z.object({
  title: z.string().min(1),
  desc: z.string().min(1),
  order: z.number().int().positive(),
  updated: dateString,
  draft: z.boolean().default(false),
  new: z.boolean().optional(),
  newUntil: dateString.optional(),
});

export const sectionSchema = z.object({
  id: z.string().min(1),
  icon: z.enum(SECTION_ICONS),
  order: z.number().int().positive(),
  title: text,
  desc: text,
  /** Показывать раздел на хабе даже без опубликованных статей. */
  showEmpty: z.boolean().optional(),
});

const stat = z.number().nonnegative().optional();

const weaponSchema = z.object({
  name: text,
  /** Количество одинаковых орудий; DPS умножается на это число. */
  count: z.number().int().positive().default(1),
  /** Снарядов за один выстрел; DPS умножается на это число. */
  projectileCount: z.number().int().positive().default(1),
  /** Пауза между снарядами залпа в секундах; в DPS не входит. */
  projectileDelay: z.number().nonnegative().default(0),
  /** Урон одного снаряда. */
  damage: z.number().nonnegative(),
  /** Урон сплеша; в DPS суммируется с damage. */
  areaDamage: z.number().nonnegative().optional(),
  /** Задержка между выстрелами в секундах. */
  fireDelay: z.number().positive(),
  /** Время наведения (warmup) в секундах. */
  warmup: z.number().nonnegative().optional(),
  /** Основное орудие: его ДПС идёт в основной ДПС карточки. */
  mainDps: z.boolean().default(false),
  /** Не учитывать орудие в максимальном (полном) ДПС карточки. */
  ignoreMaxDps: z.boolean().default(false),
  /** Дальность орудия; дальность карточки — максимум по орудиям. */
  range: z.number().nonnegative().optional(),
  /** Минимальная дистанция стрельбы (limitingMinRange). */
  minRange: z.number().nonnegative().optional(),
  /** Секция [Turret_x] в файле юнита; редактируется только в админке. */
  turret: z.string().min(1).optional(),
  /** Секция [projectile_x] в файле юнита; редактируется только в админке. */
  projectile: z.string().min(1).optional(),
  /** Бронебойность снаряда. */
  armourIgnoreAmount: z.number().nonnegative().optional(),
  /** Теги из групп weapon и sector. */
  tags: z.array(z.string().min(1)).default([]),
  spread: z.number().nonnegative().optional(),
  splashRadius: z.number().nonnegative().optional(),
  stunDuration: z.number().nonnegative().optional(),
});

export type Weapon = z.infer<typeof weaponSchema>;

const builderSchema = z.object({
  buildRange: z.number().nonnegative(),
  repairSpeed: z.number().nonnegative(),
  buildSpeed: z.number().nonnegative(),
  /** Обычные теги карточек: кого лечит/чинит. */
  healTags: z.array(z.string().min(1)).default([]),
  /** id зданий, которые может строить карточка. */
  buildings: z.array(z.string().min(1)).default([]),
});

export type Builder = z.infer<typeof builderSchema>;

const factorySchema = z.object({
  name: text,
  buildSpeed: z.number().positive(),
  /** id юнитов, которые производит завод. */
  producedUnits: z.array(z.string().min(1)).default([]),
});

export type Factory = z.infer<typeof factorySchema>;

const transportSchema = z.object({
  name: text,
  seats: z.number().int().nonnegative().default(0),
  /** Обычные теги: кого можно перевозить. */
  cargoTags: z.array(z.string().min(1)).default([]),
  unload: z.array(z.enum(UNLOAD_OPTIONS)).default([]),
});

export type Transport = z.infer<typeof transportSchema>;

/** Активная защита: максимум зарядов и время восстановления одного заряда, с. */
const chargeDefenseSchema = z.object({
  max: z.number().int().nonnegative(),
  recharge: z.number().nonnegative(),
});

export type ChargeDefense = z.infer<typeof chargeDefenseSchema>;

const domeShieldSchema = z.object({
  radius: z.number().nonnegative(),
  points: z.number().nonnegative(),
  regen: z.number().nonnegative(),
});

export type DomeShield = z.infer<typeof domeShieldSchema>;

const atmosphereSchema = z.object({
  time: z.number().nonnegative(),
});

export type Atmosphere = z.infer<typeof atmosphereSchema>;

/** Окапывание: время входа в окоп и выхода из него, с. */
const entrenchSchema = z.object({
  digIn: z.number().nonnegative(),
  digOut: z.number().nonnegative(),
});

export type Entrench = z.infer<typeof entrenchSchema>;

/** Захват зданий: время захвата и радиус поиска цели. */
const captureSchema = z.object({
  time: z.number().nonnegative(),
  radius: z.number().nonnegative(),
});

export type Capture = z.infer<typeof captureSchema>;

/** Улучшение в другие зарегистрированные карточки. */
const upgradeSchema = z.object({
  /** id карточек, в которые превращается эта карточка. */
  units: z.array(z.string().min(1)).default([]),
  /** Стоимость в кредитах. */
  cost: z.number().nonnegative().default(0),
  /** Стоимость в энергии. */
  energy: z.number().nonnegative().default(0),
  /** Время улучшения в секундах. */
  time: z.number().nonnegative().default(0),
});

export type Upgrade = z.infer<typeof upgradeSchema>;

const FTL_JUMP_TYPES = ["siv", "plasma", "tele"] as const;
export type FtlJumpType = (typeof FTL_JUMP_TYPES)[number];

const ftlJumpSchema = z.object({
  type: z.enum(FTL_JUMP_TYPES),
  chargeTime: z.number().nonnegative(),
  cooldown: z.number().nonnegative(),
  minDistance: z.number().nonnegative(),
  /** Скорость в прыжке; актуальна для СИВ. */
  jumpSpeed: z.number().nonnegative().optional(),
  /** Стоимость энергии; актуальна для плазменного прыжка. */
  energyCost: z.number().nonnegative().optional(),
});

export type FtlJump = z.infer<typeof ftlJumpSchema>;

const cardBase = z.object({
  id: z.string().min(1),
  name: text,
  faction: z.string().min(1),
  desc: text,
  tags: z.array(z.string().min(1)),
  cost: z.number().nonnegative(),
  /** Энергия обязательна; для карточек без энергии пишется 0. */
  energy: z.number().nonnegative(),
  hp: z.number().nonnegative(),
  buildTime: z.number().nonnegative(),
  shield: stat,
  armor: stat,
  selfRegen: stat,
  shieldRegen: stat,
  speed: stat,
  turnSpeed: stat,
  range: stat,
  /** Радиус обзора (fogOfWarSightRange). */
  vision: stat,
  weapons: z.array(weaponSchema).optional(),
  /** Защита от ракет: максимум зарядов и время восстановления 1 заряда (с). */
  missileDefense: chargeDefenseSchema.optional(),
  /** Защита от торпед: максимум зарядов и время восстановления 1 заряда (с). */
  torpedoDefense: chargeDefenseSchema.optional(),
  /** Лазерная защита: те же параметры, что у купольного щита. */
  laserDefense: domeShieldSchema.optional(),
  /** Купольный щит: радиус, очки защиты и восстановление (очков/с). */
  domeShield: domeShieldSchema.optional(),
  /** Способность входить в атмосферу: время в секундах. */
  atmosphere: atmosphereSchema.optional(),
  /** Окапывание: время входа в окоп и выхода из него, с. */
  entrench: entrenchSchema.optional(),
  /** Захват зданий: время захвата и радиус, с / ед. */
  capture: captureSchema.optional(),
  /** Улучшение в другие зарегистрированные карточки. */
  upgrade: upgradeSchema.optional(),
  /** Простые способности-метки без параметров. */
  tacticalInstallation: z.boolean().optional(),
  nuclearInstallation: z.boolean().optional(),
  hyperInstallation: z.boolean().optional(),
  tacticalMissileDefense: z.boolean().optional(),
  nuclearMissileDefense: z.boolean().optional(),
  hyperMissileDefense: z.boolean().optional(),
  /** Сверхсветовой прыжок. */
  ftlJump: ftlJumpSchema.optional(),
  builder: builderSchema.optional(),
  factories: z.array(factorySchema).optional(),
  transports: z.array(transportSchema).optional(),
  image: z.string().optional(),
  /** Мини-иконка: явный путь или public/img/database/mini/<id>.avif; "" скрывает. */
  miniIcon: z.string().optional(),
  role: text.optional(),
  strongVs: z.union([z.array(z.string()), text]).optional(),
  weakVs: z.union([z.array(z.string()), text]).optional(),
  draft: z.boolean().optional(),
  new: z.boolean().optional(),
  /** Дата, до которой действует плашка «Новинка!». */
  newUntil: dateString.optional(),
});

export const unitSchema = cardBase;
export const buildingSchema = cardBase;
export const miscSchema = cardBase;

export type Unit = z.infer<typeof unitSchema>;
export type Building = z.infer<typeof buildingSchema>;
export type Misc = z.infer<typeof miscSchema>;

export const factionSchema = z.object({
  id: z.string().min(1),
  order: z.number().int().positive(),
  name: text,
  color: z.string().regex(/^#[0-9a-f]{6}$/i),
  emblem: z.string().min(1),
  lore: z.string().min(1),
  desc: text,
  motto: text.optional(),
  playstyle: text.optional(),
  specialty: text.optional(),
  strengths: z.object({ ru: z.array(z.string()), en: z.array(z.string()) }).optional(),
  weaknesses: z.object({ ru: z.array(z.string()), en: z.array(z.string()) }).optional(),
  subfaction: z.union([z.boolean(), z.string().min(1)]).optional(),
});

export type Faction = z.infer<typeof factionSchema>;

export const tagSchema = z.object({
  id: z.string().min(1),
  name: text,
  group: z.enum(TAG_GROUPS),
});

export type Tag = z.infer<typeof tagSchema>;
export type Section = z.infer<typeof sectionSchema>;
export type WikiFrontMatter = z.infer<typeof wikiSchema>;

const httpUrl = z
  .url()
  .refine((value) => /^https?:\/\//i.test(value), "URL должен начинаться с http:// или https://");

const homeStatusSchema = z.enum(["none", "soon", "released"]);

export const homeSchema = z.object({
  version: z.string().trim().min(1),
  status: homeStatusSchema.default("none"),
  links: z.object({
    steam: httpUrl,
    drive: httpUrl,
    discord: httpUrl,
    telegram: httpUrl,
    youtubeRu: httpUrl,
    youtubeEn: httpUrl,
  }),
});

export type HomeData = z.infer<typeof homeSchema>;

/* — новости и рейтинг — */

const NEWS_TAGS = ["update", "news"] as const;
export type NewsTag = (typeof NEWS_TAGS)[number];

export const newsSchema = z.object({
  id: z.string().min(1),
  date: dateString,
  tag: z.enum(NEWS_TAGS),
  /** Внешняя ссылка или локальный путь; можно задать отдельно для RU/EN. */
  link: z.union([z.string().min(1), text]).optional(),
  title: text,
  text: text,
  /** Закрепить на главной. */
  featured: z.boolean().default(false),
  draft: z.boolean().default(false),
  order: z.number().int().nonnegative().default(0),
});

export type NewsItem = z.infer<typeof newsSchema>;

export const ratingSchema = z.object({
  id: z.string().min(1),
  nickname: z.string().min(1),
  rating: z.number(),
  /** Победы, поражения и количество игр из таблицы. */
  wins: z.number().int().nonnegative().optional(),
  losses: z.number().int().nonnegative().optional(),
  games: z.number().int().nonnegative().optional(),
  /** Win-rate в процентах (0–100). */
  winRate: z.number().nonnegative().max(100).optional(),
  /** Суммарные потери. */
  lossesTotalCost: z.number().nonnegative().optional(),
  lossesTotalUnits: z.number().nonnegative().optional(),
  /** Место из таблицы. */
  place: z.number().int().positive().optional(),
});

export type RatingEntry = z.infer<typeof ratingSchema>;

/* — карты, галерея, видео и подвиги — */

export const mapSchema = z.object({
  id: z.string().min(1),
  order: z.number().int().nonnegative().default(0),
  name: text,
  desc: text,
  /** Путь относительно public/; по умолчанию img/maps/<id>.avif. */
  image: z.string().optional(),
  players: z.number().int().positive().optional(),
  size: text.optional(),
  mode: text.optional(),
  author: text.optional(),
  /** Ссылка на скачивание или страницу карты. */
  download: z.string().min(1).optional(),
  new: z.boolean().optional(),
  newUntil: dateString.optional(),
});

export type MapItem = z.infer<typeof mapSchema>;

export const gallerySchema = z.object({
  id: z.string().min(1),
  order: z.number().int().nonnegative().default(0),
  /** Путь относительно src/: assets/img/gallery/<file>. */
  image: z.string().min(1),
  /** Необязательная подпись: пустая строка скрывает её на сайте. */
  caption: optionalText,
  wide: z.boolean().default(false),
});

export type GalleryItemData = z.infer<typeof gallerySchema>;

const VIDEO_LANGS = ["ru", "en"] as const;

export const videoSchema = z.object({
  id: z.string().min(1),
  order: z.number().int().nonnegative().default(0),
  youtubeId: z.string().regex(/^[A-Za-z0-9_-]{6,20}$/),
  lang: z.enum(VIDEO_LANGS),
  title: text,
  desc: text.optional(),
  date: dateString.optional(),
});

export type VideoItem = z.infer<typeof videoSchema>;

const FEAT_TYPES = ["unit", "battle"] as const;

export const featSchema = z.object({
  id: z.string().min(1),
  order: z.number().int().nonnegative().default(0),
  name: text,
  desc: text,
  /** Путь относительно public/; по умолчанию img/feats/<id>.avif. */
  image: z.string().optional(),
  date: dateString.optional(),
  new: z.boolean().optional(),
  newUntil: dateString.optional(),
  /** Подвиг одного юнита или битвы. */
  type: z.enum(FEAT_TYPES).default("unit"),
  /** Командир — запись из ratings.json. */
  commanderId: z.string().min(1).optional(),
  /** Связанные юниты из units.json. */
  unitIds: z.array(z.string().min(1)).default([]),
  /** Ручное переопределение цены юнита; иначе сумма полной стоимости unitIds. */
  cost: z.number().nonnegative().optional(),
  destroyedCost: z.number().nonnegative().optional(),
  destroyedCount: z.number().int().nonnegative().optional(),
  combatNumber: z.string().optional(),
  heroLossCost: z.number().nonnegative().optional(),
  enemyLossCost: z.number().nonnegative().optional(),
  heroLossCount: z.number().int().nonnegative().optional(),
  enemyLossCount: z.number().int().nonnegative().optional(),
});

export type FeatItem = z.infer<typeof featSchema>;
