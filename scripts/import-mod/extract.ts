/* ============================================================================
   WWN — импорт данных мода: извлечение статов, оружия и способностей.
   ============================================================================ */

import { normalizeArmourIgnoreAmount, normalizeArmourValue } from "../../src/lib/weapon-fields.ts";
import {
  type IniSection,
  last,
  type MergedIni,
  parseBool,
  parseNumber,
  parseSeconds,
  parseTicks,
  resolveValue,
  splitList,
  values,
} from "./ini.ts";
import {
  detectBuilding,
  displayDescription,
  displayName,
  type ImportFaction,
  normalizedSourceName,
  type SourceCard,
  siteIdForSourceName,
} from "./source.ts";

export interface Text {
  ru: string;
  en: string;
}

export interface TransportData {
  name: Text;
  seats: number;
  cargoTags: string[];
  unload: string[];
}

export interface EntrenchData {
  digIn: number;
  digOut: number;
}

export interface CaptureData {
  time: number;
  radius: number;
}

export interface WeaponData {
  name: Text;
  count: number;
  projectileCount: number;
  projectileDelay: number;
  damage: number;
  /** Урон сплеша; в DPS суммируется с damage. */
  areaDamage?: number;
  fireDelay: number;
  /** Время наведения (warmup) в секундах. */
  warmup?: number;
  mainDps: boolean;
  /** Не учитывать орудие в максимальном (полном) ДПС. */
  ignoreMaxDps?: boolean;
  /** Дальность орудия; дальность карточки — максимум по орудиям. */
  range?: number;
  /** Минимальная дистанция стрельбы (limitingMinRange). */
  minRange?: number;
  /** Секция [Turret_x] из файла юнита. */
  turret?: string;
  /** Секция [projectile_x] из файла юнита. */
  projectile?: string;
  armourIgnoreAmount?: number;
  tags: string[];
  spread?: number;
  splashRadius?: number;
  stunDuration?: number;
}

export interface CardPatch {
  name?: Text;
  desc?: Text;
  faction?: ImportFaction;
  tags?: string[];
  cost?: number;
  energy?: number;
  hp?: number;
  shield?: number;
  armor?: number;
  selfRegen?: number;
  shieldRegen?: number;
  speed?: number;
  turnSpeed?: number;
  range?: number;
  vision?: number;
  buildTime?: number;
  weapons?: WeaponData[];
  missileDefense?: { max: number; recharge: number };
  torpedoDefense?: { max: number; recharge: number };
  laserDefense?: { radius: number; points: number; regen: number };
  domeShield?: { radius: number; points: number; regen: number };
  atmosphere?: { time: number };
  ftlJump?: {
    type: "siv" | "plasma" | "tele";
    chargeTime: number;
    cooldown: number;
    minDistance: number;
    jumpSpeed?: number;
    energyCost?: number;
  };
  builder?: {
    buildRange: number;
    repairSpeed: number;
    buildSpeed: number;
    healTags: string[];
    buildings: string[];
  };
  factories?: Array<{ name: Text; buildSpeed: number; producedUnits: string[] }>;
  transports?: TransportData[];
  entrench?: EntrenchData;
  capture?: CaptureData;
}

export interface CardBuildResult {
  card: CardPatch;
  sourceName: string;
  isBuilding: boolean;
  id: string;
  variant: boolean;
  unresolved: string[];
}

interface TagInfo {
  id: string;
  group: string;
}

export interface BuildContext {
  tags: Map<string, TagInfo>;
  sourceToId: Map<string, string>;
  unitIds: Set<string>;
  buildingIds: Set<string>;
  /** Фабрики внутренних unit-файлов, на которые ссылаются [attachment]. */
  attachedFactories?: Map<string, { name: Text; buildSpeed: number; producedUnits: string[] }>;
  /** Транспортные отсеки внутренних unit-файлов из [attachment]. */
  attachedTransports?: Map<string, TransportData>;
  /** Время окапывания/выхода по умолчанию из DigIn/DigOut-шаблонов. */
  entrenchDefaults?: EntrenchData;
  tagAliases?: Map<string, string>;
}

function entryValues(entries: Array<[string, string]>, key: string): string[] {
  const lower = key.toLowerCase();
  return entries.filter(([k]) => k === lower).map(([, v]) => v);
}

function entryLast(entries: Array<[string, string]>, key: string): string | undefined {
  const all = entryValues(entries, key);
  return all.length > 0 ? all[all.length - 1] : undefined;
}

function getSection(merged: MergedIni, name: string): IniSection | undefined {
  return merged.sections.get(name.toLowerCase());
}

function expandEntries(
  merged: MergedIni,
  name: string,
  prefix: string,
  stack: string[] = [],
): Array<[string, string]> {
  const target = getSection(merged, name);
  if (!target || stack.includes(name.toLowerCase())) return [];
  const nextStack = [...stack, name.toLowerCase()];
  const result: Array<[string, string]> = [];

  for (const value of entryValues(target.entries, "@copyfromsection")) {
    for (const ref of splitList(value)) {
      const refName = ref.includes("_") ? ref : `${prefix}_${ref}`;
      result.push(...expandEntries(merged, refName, prefix, nextStack));
    }
  }

  for (const value of entryValues(target.entries, "copyfrom")) {
    for (const ref of splitList(value)) {
      if (ref.startsWith("${")) continue;
      const exact = getSection(merged, ref);
      const candidate = exact ? ref : `${prefix}_${ref}`;
      result.push(...expandEntries(merged, candidate, prefix, nextStack));
    }
  }

  result.push(
    ...target.entries.filter(([key]) => key !== "copyfrom" && key !== "@copyfromsection"),
  );
  return result;
}

function fieldValue(
  merged: MergedIni,
  sectionName: string,
  entries: Array<[string, string]>,
  key: string,
  fallback = "",
): string | undefined {
  const raw =
    entryLast(entries, key) ?? last(merged, sectionName, key) ?? last(merged, fallback, key);
  return raw === undefined ? undefined : resolveValue(merged, raw);
}

function numberValue(
  merged: MergedIni,
  sectionName: string,
  entries: Array<[string, string]>,
  key: string,
  fallback = "",
): number | undefined {
  return parseNumber(fieldValue(merged, sectionName, entries, key, fallback));
}

function boolValue(
  merged: MergedIni,
  sectionName: string,
  entries: Array<[string, string]>,
  key: string,
  fallback = "",
): boolean {
  return parseBool(fieldValue(merged, sectionName, entries, key, fallback), false);
}

function globalNumber(merged: MergedIni, key: string): number | undefined {
  const value = merged.globals.get(key.toLowerCase());
  return value === undefined ? undefined : parseNumber(resolveValue(merged, value));
}

function coreNumber(merged: MergedIni, key: string): number | undefined {
  const value = last(merged, "core", key);
  return value === undefined ? undefined : parseNumber(resolveValue(merged, value));
}

function coreText(merged: MergedIni, key: string): string | undefined {
  const value = last(merged, "core", key);
  return value === undefined ? undefined : resolveValue(merged, value);
}

function normalizeText(raw: string | undefined): string {
  if (!raw) return "";
  return raw
    .replace(/\\n/g, "\n")
    .split("\n")
    .map((line) =>
      line
        .trim()
        .replace(/^[-•]\s*/, "")
        .trim(),
    )
    .filter(Boolean)
    .join(" • ")
    .replace(/\s+/g, " ")
    .trim();
}

function sourceTags(merged: MergedIni): string[] {
  const result: string[] = [];
  for (const line of values(merged, "core", "tags")) {
    for (const tag of splitList(resolveValue(merged, line))) result.push(tag);
  }
  return [...new Set(result)];
}

function techLevel(merged: MergedIni): number | undefined {
  return coreNumber(merged, "techlevel") ?? parseNumber(merged.globals.get("techlevel"));
}

function tierFromTags(tags: string[]): string | undefined {
  for (const tag of tags) {
    if (/^TT/i.test(tag) || /^titan/i.test(tag)) return "titan";
    const match = /^T([1-4])/i.exec(tag);
    if (match) return `T${match[1]}`;
  }
  return undefined;
}

function classFromTags(tags: string[], isBuilding: boolean): string | undefined {
  if (isBuilding) return "building";
  const lower = tags.map((tag) => tag.toLowerCase());
  const matches = (pattern: RegExp): boolean => lower.some((tag) => pattern.test(tag));
  if (matches(/beast/) || lower.some((tag) => tag === "han")) return "beast";
  if (matches(/plant/)) return "plant";
  if (matches(/superinfantry/)) return "super-infantry";
  if (matches(/(^|t[1-4]|tt)infantry/)) return "infantry";
  if (matches(/superbot/)) return "super-bot";
  if (matches(/(^|t[1-4]|tt)bot/)) return "bot";
  if (matches(/supertank/)) return "super-tank";
  if (matches(/(^|t[1-4]|tt)tank/)) return "tank";
  if (matches(/superair/)) return "super-plane";
  if (matches(/(^|t[1-4]|tt)air|^air$|^heli$/)) return "plane";
  if (matches(/supership/)) return "super-ship";
  if (matches(/(^|t[1-4]|tt)ship|^nav$|^navt/)) return "ship";
  if (matches(/(^|t[1-4]|tt)space/)) return "space-ship";
  if (isBuilding) return "building";
  if (matches(/(^|t[1-4]|tt)supply|transportable|amphibian/)) return "tank";
  return undefined;
}

function movementFrom(merged: MergedIni, tags: string[], isBuilding: boolean): string | undefined {
  const raw = (last(merged, "movement", "movementtype") ?? "").trim().toUpperCase();
  if (raw === "LAND" || raw === "AIR" || raw === "WATER" || raw === "HOVER" || raw === "BUILDING") {
    return raw;
  }
  if (raw === "OVER_CLIFF" || raw === "OVER_CLIFF_WATER") return raw;
  if (isBuilding) return "BUILDING";
  const lower = tags.map((tag) => tag.toLowerCase());
  if (lower.some((tag) => tag === "nav" || tag.includes("ship"))) return "WATER";
  if (lower.some((tag) => tag.includes("air"))) return "AIR";
  if (lower.some((tag) => tag.includes("hover") || tag.includes("amphibian"))) return "HOVER";
  return "LAND";
}

function canonicalTag(ctx: BuildContext, id: string): string | undefined {
  const alias = ctx.tagAliases?.get(id.toLowerCase());
  if (alias && ctx.tags.has(alias)) return alias;
  if (ctx.tags.has(id)) return id;
  const lower = id.toLowerCase();
  for (const tag of ctx.tags.values()) {
    if (tag.id.toLowerCase() === lower) return tag.id;
  }
  return undefined;
}

function buildCardTags(
  merged: MergedIni,
  isBuilding: boolean,
  existing: string[],
  ctx: BuildContext,
  defaultClass?: string,
): string[] {
  const tags = sourceTags(merged);
  const result = new Set(existing);
  const existingGroups = new Set(
    existing
      .map((id) => ctx.tags.get(id)?.group)
      .filter((group): group is string => Boolean(group)),
  );

  const addIfGroupFree = (id: string | undefined, group: string): void => {
    if (!id) return;
    if (existingGroups.has(group)) return;
    const canonical = canonicalTag(ctx, id);
    if (canonical) result.add(canonical);
  };

  const tier = tierFromTags(tags) ?? (techLevel(merged) ? `T${techLevel(merged)}` : "T1");
  addIfGroupFree(tier, "tier");

  const cls = classFromTags(tags, isBuilding) ?? defaultClass;
  addIfGroupFree(cls, "class");

  const movement = movementFrom(merged, tags, isBuilding);
  addIfGroupFree(movement, "movement");

  for (const tag of tags) {
    const canonical = canonicalTag(ctx, tag);
    if (canonical && ctx.tags.get(canonical)?.group === "mod") result.add(canonical);
  }

  if (coreNumber(merged, "nanorange") !== undefined) result.add("builder");
  if (isBuilding && [...merged.sections.keys()].some((name) => name.startsWith("canbuild"))) {
    result.add("factory");
  }
  if (globalNumber(merged, "shieldRadius") || globalNumber(merged, "lasdefradius"))
    result.add("shield");
  return [...result].filter(
    (id) => ctx.tags.get(id)?.group !== "weapon" && ctx.tags.get(id)?.group !== "sector",
  );
}

function weaponTags(
  merged: MergedIni,
  turret: Array<[string, string]>,
  projectile: Array<[string, string]>,
  range: number,
  ctx: BuildContext,
  unitTags: string[],
): string[] {
  const result = new Set<string>();
  const add = (id: string): void => {
    const canonical = canonicalTag(ctx, id);
    if (canonical && ctx.tags.get(canonical)?.group === "weapon") result.add(canonical);
  };

  const exactTrue = (key: string): boolean => {
    const value = (fieldValue(merged, "attack", turret, key, "attack") ?? "").trim().toLowerCase();
    return value === "true" || value === "1";
  };
  if (exactTrue("canattackflyingunits")) add("anti-air");
  if (exactTrue("canattackgroundunits")) add("anti-ground");
  if (exactTrue("canattackunderwaterunits")) add("anti-sub");

  const pTags = entryValues(projectile, "tags").flatMap((value) =>
    splitList(resolveValue(merged, value)),
  );
  const allProjectileTags = pTags.map((tag) => tag.toLowerCase());
  if (
    unitTags.some((tag) => /^(ORB|AORB)$/i.test(tag)) ||
    allProjectileTags.some((tag) => tag.includes("orb") || tag === "space") ||
    (fieldValue(merged, "attack", turret, "canonlyattackunitswithtags", "attack") ?? "")
      .toLowerCase()
      .includes("orb")
  ) {
    add("anti-orbital");
  }
  if (
    allProjectileTags.some((tag) => tag.includes("laser")) ||
    entryLast(projectile, "beamimage")
  ) {
    add("laser");
  }
  if (
    allProjectileTags.some(
      (tag) => /^ro\d/.test(tag) || tag.includes("rocket") || tag.includes("missile"),
    )
  ) {
    add("rocket");
  }
  if (allProjectileTags.some((tag) => tag.includes("plasma"))) add("plasma");
  if (allProjectileTags.some((tag) => tag.includes("blaster"))) add("blaster");

  const areaRadius = numberValue(merged, "projectile", projectile, "arearadius");
  if (areaRadius !== undefined && areaRadius > 0) add("splash");

  const stun = entryValues(projectile, "mutator2_addresourcesareahit")
    .concat(entryValues(projectile, "mutator2_addresourcesdirecthit"))
    .concat(entryValues(projectile, "mutatorx_addresourcesareahit"))
    .some((value) => /stun\s*=/i.test(value));
  if (stun) add("stun");

  if (range >= 350) add("long");
  else if (range > 0 && range <= 80) add("close");

  return [...result];
}

function parseStun(entries: Array<[string, string]>): number | undefined {
  let max: number | undefined;
  for (const [key, value] of entries) {
    if (!key.startsWith("mutator")) continue;
    const match = /stun\s*=\s*([0-9.]+)/i.exec(value);
    if (!match) continue;
    const duration = Number(match[1]);
    if (Number.isFinite(duration) && (max === undefined || duration > max)) max = duration;
  }
  return max;
}

function weaponName(tags: string[], index: number): Text {
  if (tags.includes("rocket")) return { ru: "Ракеты", en: "Missiles" };
  if (tags.includes("laser")) return { ru: "Лазер", en: "Laser" };
  if (tags.includes("plasma")) return { ru: "Плазма", en: "Plasma" };
  if (tags.includes("blaster")) return { ru: "Бластер", en: "Blaster" };
  if (tags.includes("splash")) return { ru: "Артиллерия", en: "Artillery" };
  if (tags.includes("anti-air")) return { ru: "ПВО", en: "AA" };
  return { ru: `Орудие ${index}`, en: `Weapon ${index}` };
}

/** Ресурсы, которые тратятся не на атаку, а на защиту/способности. */
const NON_ATTACK_RESOURCES = new Set([
  "zahvat",
  "md",
  "mdh",
  "tmd",
  "tmdlimit",
  "smd",
  "smdlimit",
  "gmd",
  "gmdlimit",
  "can",
  "shield",
  "hp",
  "power",
  "stun",
  "jumpcd",
  "extraenergy",
  "energyreload",
  "mode",
]);

interface ResourceAmounts {
  resources: Map<string, number>;
  credits: number;
}

interface WeaponCycle {
  kind: "energy" | "resource" | "sustained";
  /** Сколько выстрелов даёт полный запас энергии или одна порция ресурса. */
  totalShots: number;
  /** Время восстановления запаса/порции в секундах. */
  cycle: number;
  /** Базовый интервал между выстрелами залпа. */
  baseDelay: number;
}

/** Разбирает `SORB=1,3200`, `price: 500,power=3000` и похожие записи. */
function parseResourceAmounts(raw: string | undefined): ResourceAmounts {
  const resources = new Map<string, number>();
  let credits = 0;
  for (const part of splitList(raw ?? "")) {
    const eq = part.indexOf("=");
    if (eq < 0) {
      const value = parseNumber(part);
      if (value !== undefined) credits += value;
      continue;
    }
    const key = part.slice(0, eq).trim().toLowerCase();
    const value = parseNumber(part.slice(eq + 1));
    if (!key || value === undefined) continue;
    resources.set(key, (resources.get(key) ?? 0) + value);
  }
  return { resources, credits };
}

/** Время полного восстановления энергии: energyRegen задан в тиках. */
function energyCycle(
  merged: MergedIni,
  energyUsage: number | undefined,
): { totalShots: number; cycle: number } | undefined {
  if (!(energyUsage !== undefined && energyUsage > 0)) return undefined;
  const energyMax = coreNumber(merged, "energymax");
  const energyRegen = coreNumber(merged, "energyregen");
  if (!(energyMax !== undefined && energyMax > 0)) return undefined;
  if (!(energyRegen !== undefined && energyRegen > 0)) return undefined;
  const totalShots = Math.floor(energyMax / energyUsage + 1e-9);
  if (totalShots <= 0) return undefined;
  return {
    totalShots,
    cycle: (totalShots * energyUsage) / (energyRegen * 60),
  };
}

/** Пассивная регенерация энергии в секунду. */
function energyRegenPerSecond(merged: MergedIni): number | undefined {
  const energyRegen = coreNumber(merged, "energyregen");
  return energyRegen !== undefined && energyRegen > 0 ? energyRegen * 60 : undefined;
}

/**
 * Цикл ресурса ищется по действиям, которые его выдают или тратят.
 * Для Bulyot это SORB (60+1) и цена в кредитах (60+3), поэтому побеждает 63 с.
 */
function resourceCycle(
  merged: MergedIni,
  usage: ResourceAmounts,
): { totalShots: number; cycle: number } | undefined {
  const resources = new Map(
    [...usage.resources].filter(([key, amount]) => amount > 0 && !NON_ATTACK_RESOURCES.has(key)),
  );
  if (resources.size === 0 && usage.credits <= 0) return undefined;

  const candidates: Array<{ cycle: number; shots: number }> = [];
  for (const [sectionName] of merged.sections) {
    if (!sectionName.startsWith("action") && !sectionName.startsWith("hiddenaction")) continue;
    const cooldown = parseSeconds(last(merged, sectionName, "addactioncooldowntime")) ?? 0;
    const build = parseSeconds(last(merged, sectionName, "buildspeed")) ?? 0;
    const cycle = cooldown + build;
    if (!(cycle > 0)) continue;

    const grants = new Map<string, number>();
    const consumes = new Map<string, number>();
    const addAmounts = (amounts: ResourceAmounts): void => {
      for (const [key, amount] of amounts.resources) {
        const target = amount >= 0 ? grants : consumes;
        target.set(key, (target.get(key) ?? 0) + Math.abs(amount));
      }
      if (amounts.credits > 0) {
        grants.set("credits", (grants.get("credits") ?? 0) + amounts.credits);
      } else if (amounts.credits < 0) {
        consumes.set("credits", (consumes.get("credits") ?? 0) + -amounts.credits);
      }
    };
    for (const key of ["addresources", "setresourceswithlogic", "addresourceswithlogic"]) {
      addAmounts(parseResourceAmounts(last(merged, sectionName, key)));
    }
    // price — расход; отрицательный addResources тоже расход.
    const price = parseResourceAmounts(last(merged, sectionName, "price"));
    for (const [key, amount] of price.resources) {
      if (amount > 0) consumes.set(key, (consumes.get(key) ?? 0) + amount);
    }
    if (price.credits > 0) {
      consumes.set("credits", (consumes.get("credits") ?? 0) + price.credits);
    }

    for (const [key, perShot] of resources) {
      const grant = grants.get(key) ?? 0;
      const spent = consumes.get(key) ?? 0;
      if (grant >= perShot) {
        candidates.push({ cycle, shots: Math.floor(grant / perShot + 1e-9) });
      } else if (spent >= perShot) {
        candidates.push({ cycle, shots: Math.floor(spent / perShot + 1e-9) });
      }
    }
    if (usage.credits > 0 && (consumes.get("credits") ?? 0) >= usage.credits) {
      candidates.push({
        cycle,
        shots: Math.floor((consumes.get("credits") ?? 0) / usage.credits + 1e-9),
      });
    }
  }

  let best: { cycle: number; shots: number } | undefined;
  for (const candidate of candidates) {
    if (candidate.shots <= 0) continue;
    if (
      !best ||
      candidate.cycle > best.cycle + 1e-9 ||
      (Math.abs(candidate.cycle - best.cycle) <= 1e-9 && candidate.shots > best.shots)
    ) {
      best = candidate;
    }
  }
  return best ? { totalShots: best.shots, cycle: best.cycle } : undefined;
}

/** Корневая турель для скопированных пушек: copyFrom / @copyFromSection. */
function turretRootName(merged: MergedIni, name: string, stack = new Set<string>()): string {
  const key = name.toLowerCase();
  if (stack.has(key)) return name;
  const section = getSection(merged, name);
  if (!section) return name;
  const refs = [
    ...entryValues(section.entries, "copyfrom"),
    ...entryValues(section.entries, "@copyfromsection"),
  ];
  for (const value of refs) {
    for (const ref of splitList(value)) {
      if (ref.includes("${")) continue;
      const exact = getSection(merged, ref);
      const candidate = exact ? ref : `turret_${ref}`;
      if (!getSection(merged, candidate)) continue;
      stack.add(key);
      return turretRootName(merged, candidate, stack);
    }
  }
  return name;
}

function extractWeapons(
  merged: MergedIni,
  range: number,
  ctx: BuildContext,
  unitTags: string[],
  isBuilding: boolean,
  skipTurretZero: boolean,
): WeaponData[] {
  const turretNames = [...merged.sections.keys()]
    .filter((name) => /^turret[_-]/.test(name))
    .sort((a, b) => Number(turretRootName(merged, a) !== a) - Number(turretRootName(merged, b) !== b));
  const attackDelay = parseTicks(last(merged, "attack", "shootdelay"));
  const oneShot = parseBool(last(merged, "attack", "dieonattack"), false);
  const energyFull = parseBool(coreText(merged, "energyneedstorechargetofull"), false);
  const groups = new Map<
    string,
    { weapon: WeaponData; count: number; cycle?: WeaponCycle | undefined }
  >();
  /** Алиасы «корневая турель + параметры без delay» → существующая группа. */
  const copyAliases = new Map<string, string>();

  for (const turretName of turretNames) {
    // Стандартные тактические/ядерные/гипер ракеты у юнитов не показываем:
    // это отдельное вооружение, а не обычные орудия. У ракетных шахт оставляем.
    if (!isBuilding && /^turret[_-]siloTop/i.test(turretName)) continue;
    if (skipTurretZero && /^turret[_-]0$/i.test(turretName)) continue;
    if (
      /^(turret_stun|turret_md|turret_md2|turret_td|turret_td2|turret_tmd|turret_antisilo|turret_antisilogi|turret_sva|turret_ice|turret_nu|turret_land)/i.test(
        turretName,
      )
    ) {
      continue;
    }
    const turret = expandEntries(merged, turretName, "turret");
    if (
      boolValue(merged, turretName, turret, "canshoot", "core") === false &&
      !entryLast(turret, "canshoot")
    ) {
      // По умолчанию canShoot: true, но явный false отсекаем ниже.
    }
    if ((entryLast(turret, "canshoot") ?? "").toLowerCase() === "false") continue;
    if ((entryLast(turret, "ismainnanoturret") ?? "").toLowerCase() === "true") continue;

    const projectileRef =
      entryLast(turret, "projectile") ??
      (getSection(merged, `projectile_${turretName.replace(/^turret[_-]/, "")}`)
        ? turretName.replace(/^turret[_-]/, "")
        : undefined);
    if (!projectileRef || projectileRef.includes("${")) continue;
    const projectileName = `projectile_${projectileRef}`;
    const projectile = expandEntries(merged, projectileName, "projectile");
    if (projectile.length === 0) continue;

    const direct = numberValue(merged, "projectile", projectile, "directdamage") ?? 0;
    const area = numberValue(merged, "projectile", projectile, "areadamage") ?? 0;
    if (!(direct + area > 0)) continue;

    const shootDelay = parseTicks(
      entryLast(turret, "shootdelay") ??
        entryLast(turret, "delay") ??
        last(merged, "attack", "shootdelay"),
    );
    const baseFireDelay = Math.max(shootDelay ?? attackDelay ?? 1, 1 / 60);
    const isSilo = /^turret[_-]silotop/i.test(turretName);
    const energyUsage = numberValue(merged, turretName, turret, "energyusage");
    const resourceUsage = parseResourceAmounts(
      fieldValue(merged, turretName, turret, "resourceusage"),
    );
    // Некоторые турели тратят энергию через resourceUsage:energy=1, а не energyUsage.
    const energyFromResource = energyUsage === undefined && resourceUsage.resources.has("energy");
    const effectiveEnergyUsage = energyUsage ?? resourceUsage.resources.get("energy");
    let cycle: WeaponCycle | undefined;
    if (!oneShot && !isSilo) {
      const energy = energyCycle(merged, effectiveEnergyUsage);
      const resource = resourceCycle(merged, resourceUsage);
      // energyNeedsToRechargeToFull задаёт залп; без него турель стреляет
      // непрерывно, как только энергия успевает восстановиться.
      if (energy && (energyFull || energyFromResource)) {
        if (energy.cycle > baseFireDelay + 1e-9) {
          cycle = { kind: "energy", ...energy, baseDelay: baseFireDelay };
        }
      } else if (energy && effectiveEnergyUsage) {
        const regen = energyRegenPerSecond(merged);
        if (regen) {
          cycle = {
            kind: "sustained",
            totalShots: 1,
            cycle: effectiveEnergyUsage / regen,
            baseDelay: baseFireDelay,
          };
        }
      }
      if (
        resource &&
        resource.cycle > baseFireDelay + 1e-9 &&
        (!cycle || resource.cycle > cycle.cycle + 1e-9)
      ) {
        cycle = { kind: "resource", ...resource, baseDelay: baseFireDelay };
      }
    }
    const fireDelay = cycle?.cycle ?? baseFireDelay;
    const warmup = parseTicks(entryLast(turret, "warmup"));
    const armourIgnoreAmount = normalizeArmourIgnoreAmount(
      numberValue(merged, "projectile", projectile, "armourignoreamount"),
    );
    const splashRadius = numberValue(merged, "projectile", projectile, "arearadius");
    const spread =
      numberValue(merged, "projectile", projectile, "targetgroundspread") ??
      numberValue(merged, "projectile", projectile, "spread");
    const stunDuration = parseStun(projectile);
    const weaponRange = turretRange(merged, turretName);
    const minRange = numberValue(merged, turretName, turret, "limitingminrange");
    const tags = weaponTags(merged, turret, projectile, range, ctx, unitTags);
    const turretSection = getSection(merged, turretName)?.name ?? turretName;
    const projectileSection = getSection(merged, projectileName)?.name ?? projectileName;
    // Скопированные турели (copyFrom) считаем тем же орудием: небольшие
    // отличия delay/warmup нужны только для эффекта и не создают новую пушку.
    // Одинаковые самостоятельные турели, как и раньше, объединяются по полному
    // набору параметров.
    const rootName = turretRootName(merged, turretName).toLowerCase();
    const cycleKey = cycle
      ? `${cycle.kind}:${cycle.totalShots}:${cycle.cycle.toFixed(4)}`
      : "";
    const baseKey = `${rootName}\u0000${cycleKey}\u0000${JSON.stringify({
      projectileRef,
      damage: direct,
      areaDamage: area,
      armourIgnoreAmount,
      splashRadius,
      spread,
      stunDuration,
      range: weaponRange,
      minRange,
      tags: [...tags].sort(),
    })}`;
    const isCopy = rootName !== turretName.toLowerCase();
    const ownSignature = `own\u0000${cycleKey}\u0000${JSON.stringify({
      projectileRef,
      damage: direct,
      areaDamage: area,
      fireDelay: Number(fireDelay.toFixed(4)),
      armourIgnoreAmount,
      splashRadius,
      spread,
      stunDuration,
      range: weaponRange,
      minRange,
      tags: [...tags].sort(),
    })}`;
    const signature = isCopy ? (copyAliases.get(baseKey) ?? `copy\u0000${baseKey}`) : ownSignature;

    const existing = groups.get(signature);
    if (existing) {
      existing.count += 1;
      if (!copyAliases.has(baseKey)) copyAliases.set(baseKey, signature);
      continue;
    }
    const name = weaponName(tags, groups.size + 1);
    if (!copyAliases.has(baseKey)) copyAliases.set(baseKey, signature);
    groups.set(signature, {
      count: 1,
      ...(cycle ? { cycle } : {}),
      weapon: {
        name,
        count: 1,
        projectileCount: 1,
        projectileDelay: 0,
        damage: direct,
        ...(area > 0 ? { areaDamage: area } : {}),
        fireDelay: Number(fireDelay.toFixed(4)),
        ...(warmup !== undefined && warmup > 0 ? { warmup: Number(warmup.toFixed(4)) } : {}),
        mainDps: false,
        ...(weaponRange !== undefined ? { range: weaponRange } : {}),
        ...(minRange !== undefined && minRange > 0 ? { minRange } : {}),
        turret: turretSection,
        projectile: projectileSection,
        ...(armourIgnoreAmount !== undefined ? { armourIgnoreAmount } : {}),
        tags,
        ...(spread !== undefined ? { spread } : {}),
        ...(splashRadius !== undefined ? { splashRadius } : {}),
        ...(stunDuration !== undefined ? { stunDuration } : {}),
      },
    });
  }

  const weapons = [...groups.values()].map(({ weapon, count, cycle }) => {
    if (!cycle) return { ...weapon, count };
    if (cycle.kind === "sustained") {
      return {
        ...weapon,
        count,
        projectileCount: 1,
        projectileDelay: 0,
        fireDelay: Number(Math.max(cycle.baseDelay, count * cycle.cycle).toFixed(4)),
      };
    }
    const perTurret = Math.max(1, Math.round(cycle.totalShots / count));
    const actualShots = perTurret * count;
    const volleyDelay = (perTurret - 1) * cycle.baseDelay;
    let delay = cycle.kind === "energy" ? cycle.cycle : cycle.cycle + volleyDelay;
    // Если запас не делится на число одинаковых турелей, сохраняем средний DPS.
    if (actualShots !== cycle.totalShots) {
      delay *= actualShots / cycle.totalShots;
    }
    return {
      ...weapon,
      count,
      projectileCount: perTurret,
      projectileDelay: perTurret > 1 ? Number(cycle.baseDelay.toFixed(4)) : 0,
      fireDelay: Number(delay.toFixed(4)),
    };
  });
  if (weapons.length === 0) return [];
  let best = 0;
  let bestScore = -1;
  for (const [index, weapon] of weapons.entries()) {
    const score = (weapon.damage + (weapon.areaDamage ?? 0)) * weapon.count;
    if (score > bestScore) {
      bestScore = score;
      best = index;
    }
  }
  const bestWeapon = weapons[best];
  if (bestWeapon) bestWeapon.mainDps = true;
  return weapons;
}

/** Транспортный отсек карточки или внутреннего unit-файла из [attachment]. */
export function extractTransport(merged: MergedIni, name: Text): TransportData | undefined {
  const seats = coreNumber(merged, "maxtransportingunits");
  if (seats === undefined || seats <= 0) return undefined;

  const cargoTags: string[] = [];
  const rawTags: string[] = [];
  const tagValues = values(merged, "core", "transportunitsrequiretag");
  const lastTagValue = tagValues[tagValues.length - 1];
  if (lastTagValue !== undefined) {
    for (const tag of splitList(resolveValue(merged, lastTagValue))) {
      const lower = tag.toLowerCase();
      if (lower === "0" || !lower) continue;
      rawTags.push(lower);
      if (lower.includes("sol") || lower.includes("infantry")) cargoTags.push("infantry");
      if (lower.includes("tank")) cargoTags.push("tank");
      if (lower.includes("bot")) cargoTags.push("bot");
      if (lower.includes("air") || lower.includes("ring") || lower.includes("heli"))
        cargoTags.push("plane");
      if ((lower.includes("ship") || lower.includes("sub")) && !lower.includes("space"))
        cargoTags.push("ship");
      if (lower.includes("space") || lower.includes("orb")) cargoTags.push("space-ship");
      if (lower.includes("building")) cargoTags.push("building");
      if (lower === "transportable") cargoTags.push("infantry", "tank", "bot");
    }
  }

  const unload: string[] = [];
  const templates = merged.templates.map((file) => file.toLowerCase());
  const has = (needle: string): boolean => templates.some((file) => file.includes(needle));
  if (has("transporterall")) {
    unload.push("shore", "water", "air", "underwater", "space");
  } else {
    if (has("goinorb")) unload.push("space");
    if (has("goinsub")) unload.push("underwater");
    if (has("goinship")) unload.push("water");
    if (has("goina") || has("goinhelic")) unload.push("air");
    if (has("goinsol") || has("gointransport") || has("goinring")) unload.push("shore");
  }

  // Шаблоны транспортов добавляют грузовым юнитам теги GoIn*.
  for (const section of merged.sections.values()) {
    for (const [key, value] of section.entries) {
      if (key !== "temporarilyaddtags") continue;
      for (const tag of splitList(resolveValue(merged, value))) {
        const lower = tag.toLowerCase();
        if (lower === "goinorb" || lower === "goinorba") unload.push("space");
        else if (lower === "goinsub") unload.push("underwater");
        else if (lower === "goinnav") unload.push("water");
        else if (lower === "goina" || lower === "goinhelic") unload.push("air");
        else if (lower === "goinring" || lower === "goinringa") unload.push("air", "shore");
        else if (lower === "gointransport" || lower === "goinsol") unload.push("shore");
      }
    }
  }

  // Запасной вариант — по требованиям к грузу.
  for (const tag of rawTags) {
    if (tag.includes("air") || tag.includes("helic")) unload.push("air");
    if (tag.includes("sub")) unload.push("underwater");
    if (tag.includes("nav") || (tag.includes("ship") && !tag.includes("space")))
      unload.push("water");
    if (tag.includes("orb") || tag.includes("space")) unload.push("space");
    if (
      tag === "transportable" ||
      tag.includes("sol") ||
      tag.includes("infantry") ||
      tag.includes("tank") ||
      tag.includes("bot")
    ) {
      unload.push("shore");
    }
  }

  return {
    name,
    seats,
    cargoTags: [...new Set(cargoTags)],
    unload: [...new Set(unload)],
  };
}

function extractAbilities(
  merged: MergedIni,
  ctx: BuildContext,
  cardName: Text,
): Pick<
  CardPatch,
  | "missileDefense"
  | "torpedoDefense"
  | "laserDefense"
  | "domeShield"
  | "atmosphere"
  | "ftlJump"
  | "entrench"
  | "capture"
  | "builder"
  | "factories"
  | "transports"
> {
  const result: ReturnType<typeof extractAbilities> = {};
  const templates = merged.templates.map((file) => file.toLowerCase());
  const hasTemplate = (needle: string): boolean => templates.some((file) => file.includes(needle));

  if (hasTemplate("antitact") || merged.sections.has("action_buildtmd")) {
    result.missileDefense = { max: 1, recharge: 16 };
  } else if (hasTemplate("antinu") || merged.sections.has("action_buildantinuke")) {
    result.missileDefense = { max: 1, recharge: 80 };
  } else if (hasTemplate("antigi") || merged.sections.has("action_buildantigi")) {
    result.missileDefense = { max: 1, recharge: 200 };
  }

  if (
    hasTemplate("depthcharges") ||
    merged.sections.has("turret_td") ||
    merged.sections.has("projectile_torpedo")
  ) {
    result.torpedoDefense = { max: 1, recharge: 10 };
  }

  const laserRadius = globalNumber(merged, "lasdefradius") ?? coreNumber(merged, "lasdefradius");
  const laserPoints = globalNumber(merged, "energymax") ?? coreNumber(merged, "energymax");
  if (
    laserRadius !== undefined &&
    laserRadius > 0 &&
    laserPoints !== undefined &&
    laserPoints > 0
  ) {
    result.laserDefense = {
      radius: laserRadius,
      points: laserPoints,
      regen: coreNumber(merged, "energyregen") ?? 0.1,
    };
  }

  const shieldRadius = globalNumber(merged, "shieldradius") ?? coreNumber(merged, "shieldradius");
  const shieldPoints = globalNumber(merged, "maxshield") ?? coreNumber(merged, "maxshield");
  if (
    shieldRadius !== undefined &&
    shieldRadius > 0 &&
    shieldPoints !== undefined &&
    shieldPoints > 0
  ) {
    result.domeShield = {
      radius: shieldRadius,
      points: shieldPoints,
      regen: coreNumber(merged, "shieldregen") ?? 0,
    };
  }

  const atmo = globalNumber(merged, "atmo") ?? coreNumber(merged, "atmo");
  if (atmo !== undefined && atmo > 0) result.atmosphere = { time: atmo };

  const actionSeconds = (sectionName: string): number | undefined => {
    const raw = last(merged, sectionName, "buildspeed");
    return raw ? parseSeconds(resolveValue(merged, raw)) : undefined;
  };

  const hasDigIn = templates.some((file) => file.endsWith("digin.template"));
  const hasDigOut = templates.some((file) => file.endsWith("digout.template"));
  if (hasDigIn || hasDigOut) {
    const defaults = ctx.entrenchDefaults ?? { digIn: 0, digOut: 0 };
    result.entrench = {
      digIn: (hasDigIn ? actionSeconds("action_digin") : undefined) ?? defaults.digIn,
      digOut: (hasDigOut ? actionSeconds("action_digout") : undefined) ?? defaults.digOut,
    };
  }

  // Превращение в турель (Всепроходимый) считаем окапыванием.
  if (!result.entrench) {
    for (const sectionName of merged.sections.keys()) {
      const texts = [
        ...values(merged, sectionName, "text"),
        ...values(merged, sectionName, "text_ru"),
      ].map((value) => resolveValue(merged, value));
      if (!texts.some((text) => /convert to turret|в турель/i.test(text))) continue;
      const time = actionSeconds(sectionName);
      if (time === undefined) continue;
      const defaults = ctx.entrenchDefaults ?? { digIn: 0, digOut: 0 };
      result.entrench = { digIn: time, digOut: defaults.digOut };
      break;
    }
  }

  if (templates.some((file) => file.endsWith("zahvat.template"))) {
    let radius = 0;
    for (const raw of values(merged, "action_zahvat", "islocked")) {
      const text = resolveValue(merged, raw);
      for (const match of text.matchAll(/withinRange\s*=\s*(\d+)/gi)) {
        radius = Math.max(radius, Number(match[1]));
      }
    }
    result.capture = {
      time: actionSeconds("action_zahvat") ?? 0,
      radius,
    };
  }

  const jumpCharge = globalNumber(merged, "jumpwu") ?? coreNumber(merged, "jumpwu");
  const jumpCooldown = globalNumber(merged, "jumpcd") ?? coreNumber(merged, "jumpcd");
  if (jumpCharge !== undefined && jumpCharge > 0 && jumpCooldown !== undefined) {
    let type: "siv" | "plasma" | "tele" = "siv";
    let minDistance = 2000;
    if (hasTemplate("pejump")) {
      type = "plasma";
      minDistance = 1000;
    } else if (hasTemplate("telejump")) {
      type = "tele";
      minDistance = 2500;
    }
    const energyCost = globalNumber(merged, "jumpprice") ?? coreNumber(merged, "jumpprice");
    result.ftlJump = {
      type,
      chargeTime: jumpCharge,
      cooldown: jumpCooldown,
      minDistance,
      ...(energyCost !== undefined && energyCost > 0 ? { energyCost } : {}),
    };
  }

  const nanoRange = coreNumber(merged, "nanorange");
  if (nanoRange !== undefined && nanoRange > 0) {
    const healTags: string[] = [];
    for (const value of values(merged, "core", "canrepairunitsonlywithtags")) {
      for (const tag of splitList(resolveValue(merged, value))) {
        const lower = tag.toLowerCase();
        if (lower.includes("infantry")) healTags.push("infantry");
        else if (lower.includes("bot")) healTags.push("bot");
        else if (lower.includes("tank")) healTags.push("tank");
        else if (lower.includes("aircraft")) healTags.push("plane");
        else if (lower.includes("ship") || lower.includes("sub")) healTags.push("ship");
        else if (lower.includes("spacecraft") || lower.includes("capital"))
          healTags.push("space-ship");
        else if (lower.includes("building")) healTags.push("building");
      }
    }
    const buildable: string[] = [];
    for (const sectionName of merged.sections.keys()) {
      if (!sectionName.startsWith("canbuild")) continue;
      for (const value of values(merged, sectionName, "name")) {
        for (const token of splitList(resolveValue(merged, value))) {
          if (token.includes("${") || token.includes("(") || token.includes("*")) continue;
          const id = ctx.sourceToId.get(normalizedSourceName(token));
          if (id && ctx.buildingIds.has(id)) buildable.push(id);
        }
      }
    }
    result.builder = {
      buildRange: nanoRange,
      repairSpeed: coreNumber(merged, "nanorepairspeed") ?? 0,
      buildSpeed: 1,
      healTags: [...new Set(healTags)],
      buildings: [...new Set(buildable)],
    };
  }

  const produced: string[] = [];
  for (const name of merged.sections.keys()) {
    if (!name.startsWith("canbuild")) continue;
    for (const value of values(merged, name, "name")) {
      for (const token of splitList(resolveValue(merged, value))) {
        if (token.includes("${") || token.includes("(") || token.includes("*")) continue;
        const id = ctx.sourceToId.get(normalizedSourceName(token));
        if (id && ctx.unitIds.has(id)) produced.push(id);
      }
    }
  }
  const factories: NonNullable<CardPatch["factories"]> = [];
  if (produced.length > 0) {
    factories.push({
      name: cardName,
      buildSpeed: coreNumber(merged, "nanofactoryspeed") ?? 1,
      producedUnits: [...new Set(produced)],
    });
  }

  if (ctx.attachedFactories) {
    for (const sectionName of merged.sections.keys()) {
      if (!sectionName.startsWith("attachment")) continue;
      for (const value of values(merged, sectionName, "oncreatespawnunitof")) {
        const target = ctx.attachedFactories.get(normalizedSourceName(value.trim()));
        if (!target || target.producedUnits.length === 0) continue;
        factories.push({
          name: target.name,
          buildSpeed: target.buildSpeed,
          producedUnits: [...new Set(target.producedUnits)],
        });
      }
    }
  }

  if (factories.length > 0) {
    const unique = new Map<string, (typeof factories)[number]>();
    for (const factory of factories) {
      unique.set(
        `${factory.name.ru}\u0000${factory.name.en}\u0000${factory.buildSpeed}\u0000${factory.producedUnits.join(",")}`,
        factory,
      );
    }
    result.factories = [...unique.values()];
  }

  const transports: TransportData[] = [];
  const directTransport = extractTransport(merged, cardName);
  if (directTransport) transports.push(directTransport);
  if (ctx.attachedTransports) {
    for (const sectionName of merged.sections.keys()) {
      if (!sectionName.startsWith("attachment")) continue;
      for (const value of values(merged, sectionName, "oncreatespawnunitof")) {
        const target = ctx.attachedTransports.get(normalizedSourceName(value.trim()));
        if (target) transports.push(target);
      }
    }
  }
  if (transports.length > 0) {
    const unique = new Map<string, TransportData>();
    for (const transport of transports) {
      unique.set(
        `${transport.name.ru}\u0000${transport.name.en}\u0000${transport.seats}\u0000${transport.cargoTags.join(",")}\u0000${transport.unload.join(",")}`,
        transport,
      );
    }
    result.transports = [...unique.values()];
  }

  return result;
}

function normalizeTurretRef(raw: string | undefined): string | undefined {
  const cleaned = raw
    ?.trim()
    .replace(/^\[\s*/, "")
    .replace(/\s*\]$/, "")
    .trim();
  if (!cleaned) return undefined;
  if (/^turret/i.test(cleaned)) return cleaned;
  return `turret_${cleaned}`;
}

/** Дальность орудия: limitingRange, иначе maxAttackRange. */
function turretRange(merged: MergedIni, rawTurret: string | undefined): number | undefined {
  const turretName = normalizeTurretRef(rawTurret);
  if (!turretName) return undefined;
  const entries = expandEntries(merged, turretName, "turret");
  if (entries.length === 0) return undefined;

  const limitingRange = numberValue(merged, turretName, entries, "limitingrange");
  if (limitingRange !== undefined && limitingRange > 0) return limitingRange;

  const maxAttackRange = numberValue(merged, turretName, entries, "maxattackrange", "attack");
  return maxAttackRange !== undefined && maxAttackRange > 0 ? maxAttackRange : undefined;
}

/** Максимальная дальность среди орудий. */
export function maxWeaponRange(
  weapons: ReadonlyArray<{ range?: number }> | undefined,
): number | undefined {
  let result: number | undefined;
  for (const weapon of weapons ?? []) {
    const range = weapon.range;
    if (!(range !== undefined && range > 0)) continue;
    if (result === undefined || range > result) result = range;
  }
  return result;
}

export function buildCard(
  card: SourceCard,
  ctx: BuildContext,
  existing?: {
    id: string;
    tags?: string[];
  },
  defaultClass?: string,
): CardBuildResult {
  const merged = card.merged;
  const name = displayName(merged) ?? { ru: card.sourceName, en: card.sourceName };
  const rawDesc = displayDescription(merged);
  const desc = rawDesc
    ? { ru: normalizeText(rawDesc.ru) || name.ru, en: normalizeText(rawDesc.en) || name.en }
    : undefined;

  const priceRaw = coreText(merged, "price") ?? merged.globals.get("price");
  const priceResolved = priceRaw ? resolveValue(merged, priceRaw) : undefined;
  let cost = parseNumber(priceResolved?.split(",")[0]);
  if (cost === undefined) cost = globalNumber(merged, "price");
  const energyFromPrice = priceResolved
    ? /power\s*=\s*([0-9.]+)/i.exec(priceResolved)?.[1]
    : undefined;
  const energy =
    globalNumber(merged, "energy") ??
    parseNumber(energyFromPrice) ??
    coreNumber(merged, "power") ??
    0;

  const hp = globalNumber(merged, "maxhp") ?? coreNumber(merged, "maxhp") ?? 0;
  const buildTime = parseSeconds(coreText(merged, "buildspeed")) ?? 0;

  const armor = normalizeArmourValue(
    coreNumber(merged, "armour") ?? globalNumber(merged, "armour"),
  );
  const shield = globalNumber(merged, "maxshield") ?? coreNumber(merged, "maxshield");
  const shieldRegen = coreNumber(merged, "shieldregen");
  const selfRegen = coreNumber(merged, "selfregenrate");
  const speed =
    coreNumber(merged, "movespeed") ?? parseNumber(last(merged, "movement", "movespeed"));
  const turnSpeed =
    coreNumber(merged, "maxturnspeed") ?? parseNumber(last(merged, "movement", "maxturnspeed"));
  const fallbackRange = parseNumber(
    coreText(merged, "maxattackrange") ?? last(merged, "attack", "maxattackrange"),
  );
  const vision =
    globalNumber(merged, "fogofwarsightrange") ?? coreNumber(merged, "fogofwarsightrange");
  const unitTags = sourceTags(merged);
  const tags = buildCardTags(merged, card.isBuilding, existing?.tags ?? [], ctx, defaultClass);
  const skipTurretZero = new Set(["skms", "starwarrior", "lcfzr"]).has(
    normalizedSourceName(card.sourceName),
  );
  const weapons = extractWeapons(
    merged,
    fallbackRange ?? 0,
    ctx,
    unitTags,
    card.isBuilding,
    skipTurretZero,
  );
  const range = maxWeaponRange(weapons) ?? fallbackRange;
  const abilities = extractAbilities(merged, ctx, name);

  const id = existing?.id ?? siteIdForSourceName(card.sourceName);
  const patch: CardPatch = {
    name,
    ...(desc ? { desc } : {}),
    faction: card.faction,
    tags,
    ...(cost !== undefined ? { cost } : {}),
    energy,
    hp,
    ...(armor !== undefined ? { armor } : {}),
    ...(shield !== undefined ? { shield } : {}),
    ...(shieldRegen !== undefined ? { shieldRegen } : {}),
    ...(selfRegen !== undefined ? { selfRegen } : {}),
    ...(speed !== undefined ? { speed } : {}),
    ...(turnSpeed !== undefined ? { turnSpeed } : {}),
    ...(range !== undefined && range > 0 && weapons.length > 0 ? { range } : {}),
    ...(vision !== undefined ? { vision } : {}),
    buildTime,
    ...(weapons.length > 0 ? { weapons } : {}),
    ...abilities,
  };

  return {
    card: patch,
    sourceName: card.sourceName,
    isBuilding: card.isBuilding,
    id,
    variant: card.variant,
    unresolved: merged.unresolved,
  };
}

export { detectBuilding };
