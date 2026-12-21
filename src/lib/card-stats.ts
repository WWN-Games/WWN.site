/* ============================================================================
   WWN — чистые расчёты карточек: полная стоимость, DPS оружия, фильтрация
   оружия по тегам и проценты полос. Модуль не зависит от Astro и DOM,
   поэтому его используют и сборка, и Svelte-острова, и тесты.
   ============================================================================ */

import type { TagMatchMode } from "./database-constants";
import type { Lang } from "./site";

export interface WeaponLike {
  count?: number | undefined;
  projectileCount?: number | undefined;
  damage: number;
  areaDamage?: number | undefined;
  fireDelay: number;
  range?: number | undefined;
  tags?: readonly string[] | undefined;
  mainDps?: boolean | undefined;
  /** Не учитывать орудие в максимальном (полном) ДПС карточки. */
  ignoreMaxDps?: boolean | undefined;
}

/** Минимум полей оружия для фильтрации по тегам. */
export interface WeaponTagSource {
  tags?: readonly string[] | undefined;
}

/** Компактное оружие для клиентского индекса: только теги и готовый DPS. */
export interface WeaponSummaryLike extends WeaponTagSource {
  dps: number;
  mainDps?: boolean | undefined;
  ignoreMaxDps?: boolean | undefined;
}

export const STAT_KEYS = ["hp", "shield", "armor", "vision", "dps", "speed", "range"] as const;
export type StatKey = (typeof STAT_KEYS)[number];

/** Минимум полей карточки, нужный для расчёта полос. */
export interface StatValueSource {
  hp: number;
  shield: number;
  armor: number;
  vision: number;
  mainDps: number;
  speed: number;
  range: number;
}

interface StatScaleEntry {
  max: number;
  median: number;
}

export type StatScale = Record<StatKey, StatScaleEntry | null>;

/** Эти полосы показываются даже при нулевых значениях у всей выборки. */
const ALWAYS_VISIBLE_STATS = new Set<StatKey>(["dps", "armor", "vision"]);

/** Полная стоимость = цена + энергия / 4. */
export function fullCost(cost: number, energy: number): number {
  return cost + Math.max(0, energy) / 4;
}

/**
 * DPS одного орудия: пушки × снаряды за выстрел × (урон снаряда + урон сплеша) /
 * задержка между выстрелами.
 */
export function weaponDps(weapon: WeaponLike): number {
  const count = Number.isFinite(weapon.count) ? Math.max(1, weapon.count ?? 1) : 1;
  const projectiles = Number.isFinite(weapon.projectileCount)
    ? Math.max(1, weapon.projectileCount ?? 1)
    : 1;
  const damage = weapon.damage + (weapon.areaDamage ?? 0);
  if (!(damage > 0) || !(weapon.fireDelay > 0)) return 0;
  return (count * projectiles * damage) / weapon.fireDelay;
}

/** Суммарный DPS всех орудий без учёта флагов. */
function totalWeaponDps(weapons: readonly WeaponLike[] | undefined): number {
  if (!weapons?.length) return 0;
  let sum = 0;
  for (const weapon of weapons) sum += weaponDps(weapon);
  return sum;
}

/** Максимальный ДПС: все орудия, кроме отмеченных «игнорировать». */
export function maxWeaponDps(weapons: readonly WeaponLike[] | undefined): number {
  if (!weapons?.length) return 0;
  let sum = 0;
  for (const weapon of weapons) {
    if (!weapon.ignoreMaxDps) sum += weaponDps(weapon);
  }
  return sum;
}

/** Максимальная дальность среди орудий; undefined, если она нигде не указана. */
export function maxWeaponRange(weapons: readonly WeaponLike[] | undefined): number | undefined {
  let result: number | undefined;
  for (const weapon of weapons ?? []) {
    if (!(weapon.range !== undefined && weapon.range > 0)) continue;
    if (result === undefined || weapon.range > result) result = weapon.range;
  }
  return result;
}

/**
 * Основной ДПС: сумма только отмеченных орудий.
 * Если ни одно орудие не отмечено, основной ДПС равен полному.
 */
export function mainWeaponDps(weapons: readonly WeaponLike[] | undefined): number {
  if (!weapons?.length) return 0;
  const primary = weapons.filter((weapon) => weapon.mainDps);
  return totalWeaponDps(primary.length > 0 ? primary : weapons);
}

/** Подходит ли оружие под выбранные теги с учётом режима И / ИЛИ. */
function weaponMatchesTags(
  weapon: WeaponTagSource,
  tags: readonly string[],
  mode: TagMatchMode,
): boolean {
  if (tags.length === 0) return true;
  const weaponTags = weapon.tags ?? [];
  return mode === "any"
    ? tags.some((id) => weaponTags.includes(id))
    : tags.every((id) => weaponTags.includes(id));
}

/** Оставляет только оружие, подходящее под выбранные теги. */
export function filterWeapons<T extends WeaponTagSource>(
  weapons: readonly T[],
  tags: readonly string[],
  mode: TagMatchMode,
): T[] {
  if (tags.length === 0) return [...weapons];
  return weapons.filter((weapon) => weaponMatchesTags(weapon, tags, mode));
}

/** Максимальный DPS только тех оружий, которые подходят под выбранные теги. */
export function filteredWeaponDps(
  weapons: readonly WeaponLike[] | undefined,
  tags: readonly string[],
  mode: TagMatchMode,
): number {
  if (!weapons?.length) return 0;
  if (tags.length === 0) return maxWeaponDps(weapons);
  return maxWeaponDps(filterWeapons(weapons, tags, mode));
}

/** Основной ДПС только по оружию, подходящему под выбранные теги. */
export function filteredMainWeaponDps(
  weapons: readonly WeaponLike[] | undefined,
  tags: readonly string[],
  mode: TagMatchMode,
): number {
  if (!weapons?.length) return 0;
  return mainWeaponDps(filterWeapons(weapons, tags, mode));
}

/** Есть ли у карточки хотя бы одно оружие под выбранные теги. */
export function hasMatchingWeapon(
  weapons: readonly WeaponTagSource[] | undefined,
  tags: readonly string[],
  mode: TagMatchMode,
): boolean {
  if (tags.length === 0) return true;
  if (!weapons?.length) return false;
  return weapons.some((weapon) => weaponMatchesTags(weapon, tags, mode));
}

/** Максимальный DPS по компактному оружию (готовый dps уже посчитан на сборке). */
export function filteredWeaponDpsSummary(
  weapons: readonly WeaponSummaryLike[] | undefined,
  tags: readonly string[],
  mode: TagMatchMode,
): number {
  if (!weapons?.length) return 0;
  let sum = 0;
  for (const weapon of weapons) {
    if (tags.length > 0 && !weaponMatchesTags(weapon, tags, mode)) continue;
    if (!weapon.ignoreMaxDps) sum += weapon.dps;
  }
  return sum;
}

/** Основной DPS по компактному оружию: отмеченные mainDps, иначе все подходящие. */
export function filteredMainWeaponDpsSummary(
  weapons: readonly WeaponSummaryLike[] | undefined,
  tags: readonly string[],
  mode: TagMatchMode,
): number {
  if (!weapons?.length) return 0;
  const matching =
    tags.length > 0 ? weapons.filter((weapon) => weaponMatchesTags(weapon, tags, mode)) : weapons;
  const primary = matching.filter((weapon) => weapon.mainDps);
  let sum = 0;
  for (const weapon of primary.length > 0 ? primary : matching) sum += weapon.dps;
  return sum;
}

/** Доступные для фильтра теги оружия и секторов: сначала оружие, затем секторы. */
export function availableWeaponTags(
  tags: readonly { id: string; group: string; name: Record<Lang, string> }[],
  weapons: readonly { tags?: readonly string[] | undefined }[],
  lang: Lang,
): { id: string; label: string }[] {
  const ids = new Set(weapons.flatMap((weapon) => weapon.tags ?? []));
  return tags
    .filter((tag) => (tag.group === "weapon" || tag.group === "sector") && ids.has(tag.id))
    .toSorted(
      (a, b) =>
        (a.group === "weapon" ? 0 : 1) - (b.group === "weapon" ? 0 : 1) ||
        a.name[lang].localeCompare(b.name[lang], lang),
    )
    .map((tag) => ({ id: tag.id, label: tag.name[lang] }));
}

/** Переключить тег в списке выбранных. */
export function toggleTag(ids: readonly string[], id: string): string[] {
  return ids.includes(id) ? ids.filter((tag) => tag !== id) : [...ids, id];
}

function medianOf(values: readonly number[]): number {
  const mid = Math.floor(values.length / 2);
  if (values.length % 2) return values[mid] ?? 0;
  return ((values[mid - 1] ?? 0) + (values[mid] ?? 0)) / 2;
}

/**
 * Линейная шкала по текущей выборке: максимум каждого стата становится 100%.
 * HP и щит делят максимум внутри своей пары.
 * Нулевые значения не участвуют в расчёте шкалы и медианы.
 */
export function computeStatScale(items: readonly StatValueSource[]): StatScale {
  const scale = {} as StatScale;
  for (const key of STAT_KEYS) {
    const values = items
      .map((item) => (key === "dps" ? item.mainDps : item[key]))
      .filter((value) => value > 0)
      .toSorted((a, b) => a - b);
    if (!values.length) {
      scale[key] = ALWAYS_VISIBLE_STATS.has(key) ? { max: 0, median: 0 } : null;
      continue;
    }
    scale[key] = {
      max: values[values.length - 1] ?? 0,
      median: medianOf(values),
    };
  }

  const hpShieldMax = Math.max(scale.hp?.max ?? 0, scale.shield?.max ?? 0);
  if (scale.hp) scale.hp.max = hpShieldMax;
  if (scale.shield) scale.shield.max = hpShieldMax;

  return scale;
}

/** Линейный процент: 0 — пусто, max — 100%, значения выше max обрезаются. */
export function barPercent(value: number, max: number | null | undefined): number {
  if (!(value > 0) || !(max && max > 0)) return 0;
  const percent = (value / max) * 100;
  return Math.min(100, Math.round(percent * 100) / 100);
}

/** Компактный формат значения полосы: 2 знака < 10, 1 знак < 1000, дальше целое. */
export function formatStat(value: number): string {
  if (!Number.isFinite(value) || value === 0) return "0";
  const magnitude = Math.abs(value);
  if (magnitude < 10) {
    const rounded = Math.round(value * 100) / 100;
    return String(rounded);
  }
  if (magnitude < 1000) {
    const rounded = Math.round(value * 10) / 10;
    return String(rounded);
  }
  return String(Math.round(value));
}
