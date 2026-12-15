import { promises as fs } from "node:fs";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { COLLECTION_SCHEMAS } from "../../src/lib/collections.ts";
import type { CollectionName } from "../../src/lib/content-constants.ts";
import {
  CARD_TAG_GROUPS,
  UNLOAD_OPTIONS,
  WEAPON_TAG_GROUPS,
} from "../../src/lib/content-constants.ts";
import {
  normalizeArmourIgnoreAmount,
  normalizeArmourValue,
  normalizeWeaponName,
} from "../../src/lib/weapon-fields.ts";
import { isRealDate, todayIso } from "../shared/date.ts";
import { isOrderedCollection, nextOrder } from "../shared/order.ts";
import { isSlug, isTagId } from "../shared/slug.ts";
import type {
  Card,
  CollectionItem,
  Faction,
  FeatItem,
  GalleryItemData,
  MapItem,
  NewsItem,
  RatingEntry,
  Section,
  Tag,
  VideoItem,
} from "../shared/types.ts";
import { extractYouTubeId } from "../shared/youtube.ts";
import { SITE_ROOT } from "./config.ts";
import { collectionPath, readFactions, readItems, readSections, readTags } from "./data.ts";
import { atomicWrite, fileExists, HttpError, isInside, readText } from "./http.ts";
import { deleteJsonItem, updateJsonItem } from "./json-edit.ts";
import { runValidation } from "./validation.ts";
import { fetchYouTubeMetadata } from "./youtube.ts";

const PUBLIC_ROOT = path.join(SITE_ROOT, "public");
const SRC_ROOT = path.join(SITE_ROOT, "src");

function stringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string" && item.trim() !== "");
}

function zodMessages(
  prefix: string,
  error: { issues: Array<{ path: PropertyKey[]; message: string }> },
): string[] {
  return error.issues.map((issue) => {
    const at = issue.path.map(String).join(".");
    return `${prefix}${at ? `.${at}` : ""}: ${issue.message}`;
  });
}

/** Обрезает текст и убирает пустой EN — схема сама подставит en = ru. */
function cleanText(
  value: { ru?: string; en?: string } | undefined,
): { ru: string; en?: string } | undefined {
  if (!value) return undefined;
  const ru = value.ru?.trim() ?? "";
  const en = value.en?.trim() ?? "";
  if (!ru && !en) return undefined;
  return en ? { ru: ru || en, en } : { ru: ru || en };
}

/** Имя секции мода: без пробелов и обрамляющих квадратных скобок. */
function cleanSectionRef(value: string | undefined): string | undefined {
  const cleaned = value
    ?.trim()
    .replace(/^\[\s*/, "")
    .replace(/\s*\]$/, "")
    .trim();
  return cleaned || undefined;
}

function cleanTextOrList(
  value: string[] | { ru?: string; en?: string } | undefined,
): string[] | { ru: string; en?: string } | undefined {
  if (Array.isArray(value)) return stringArray(value);
  return cleanText(value);
}

function cardPayload(item: Card): Record<string, unknown> {
  const weapons = item.weapons?.map((weapon) => ({
    ...weapon,
    name: normalizeWeaponName(cleanText(weapon.name) ?? weapon.name),
    count: Math.max(1, Math.round(weapon.count ?? 1)),
    projectileCount: Math.max(1, Math.round(weapon.projectileCount ?? 1)),
    projectileDelay: Math.max(0, weapon.projectileDelay ?? 0),
    areaDamage: weapon.areaDamage !== undefined ? Math.max(0, weapon.areaDamage) : undefined,
    warmup: weapon.warmup !== undefined ? Math.max(0, weapon.warmup) : undefined,
    ignoreMaxDps: weapon.ignoreMaxDps === true ? true : undefined,
    range: weapon.range !== undefined ? Math.max(0, weapon.range) : undefined,
    minRange: weapon.minRange !== undefined ? Math.max(0, weapon.minRange) : undefined,
    armourIgnoreAmount: normalizeArmourIgnoreAmount(weapon.armourIgnoreAmount),
    turret: cleanSectionRef(weapon.turret),
    projectile: cleanSectionRef(weapon.projectile),
    tags: [...new Set(stringArray(weapon.tags))],
  }));
  return {
    ...item,
    id: item.id.trim(),
    name: cleanText(item.name),
    faction: item.faction.trim(),
    desc: cleanText(item.desc),
    tags: [...new Set(stringArray(item.tags))],
    armor: normalizeArmourValue(item.armor),
    range: item.range,
    image: item.image?.replace(/^\/+/, ""),
    miniIcon: item.miniIcon === "" ? "" : item.miniIcon?.replace(/^\/+/, "") || undefined,
    role: cleanText(item.role),
    strongVs: cleanTextOrList(item.strongVs),
    weakVs: cleanTextOrList(item.weakVs),
    weapons,
    builder: item.builder
      ? {
          ...item.builder,
          healTags: [...new Set(stringArray(item.builder.healTags))],
          buildings: [...new Set(stringArray(item.builder.buildings))],
        }
      : undefined,
    factories: item.factories?.length
      ? item.factories.map((factory) => ({
          ...factory,
          name: cleanText(factory.name),
          producedUnits: [...new Set(stringArray(factory.producedUnits))],
        }))
      : undefined,
    transports: item.transports?.length
      ? item.transports.map((transport) => ({
          ...transport,
          name: cleanText(transport.name),
          cargoTags: [...new Set(stringArray(transport.cargoTags))],
          unload: [...new Set(transport.unload)].filter((option) =>
            (UNLOAD_OPTIONS as readonly string[]).includes(option),
          ),
        }))
      : undefined,
  };
}

function factionPayload(item: Faction): Record<string, unknown> {
  return {
    ...item,
    id: item.id.trim(),
    name: cleanText(item.name),
    color: item.color.trim(),
    emblem: item.emblem
      .trim()
      .replace(/^\/+/, "")
      .replace(/^src\//, ""),
    lore: item.lore.trim(),
    desc: cleanText(item.desc),
    motto: cleanText(item.motto),
    playstyle: cleanText(item.playstyle),
    specialty: cleanText(item.specialty),
    strengths: item.strengths
      ? { ru: stringArray(item.strengths.ru), en: stringArray(item.strengths.en) }
      : undefined,
    weaknesses: item.weaknesses
      ? { ru: stringArray(item.weaknesses.ru), en: stringArray(item.weaknesses.en) }
      : undefined,
    subfaction: item.subfaction,
  };
}

function tagPayload(item: Tag): Record<string, unknown> {
  return { id: item.id.trim(), name: cleanText(item.name), group: item.group };
}

function sectionPayload(item: Section): Record<string, unknown> {
  return {
    id: item.id.trim(),
    icon: item.icon,
    order: item.order,
    title: cleanText(item.title),
    desc: cleanText(item.desc),
    showEmpty: item.showEmpty || undefined,
  };
}

/** Сохраняет порядок ключей существующей записи, чтобы diff оставался маленьким. */
function orderLike(
  current: Record<string, unknown>,
  next: Record<string, unknown>,
): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const key of Object.keys(current)) {
    if (key in next) result[key] = next[key];
  }
  for (const key of Object.keys(next)) {
    if (!(key in result)) result[key] = next[key];
  }
  return result;
}

async function validateCard(
  name: "units" | "buildings" | "misc",
  item: Card,
  originalId: string | undefined,
): Promise<Card> {
  item.id = item.id.trim();
  item.faction = item.faction.trim();
  if (!isSlug(item.id)) throw new HttpError(400, "id: только латиница, цифры и дефис");
  if (
    !Number.isFinite(item.cost) ||
    !Number.isFinite(item.energy) ||
    !Number.isFinite(item.hp) ||
    !Number.isFinite(item.buildTime)
  ) {
    throw new HttpError(400, "cost, energy, hp и buildTime должны быть числами");
  }
  if (item.energy < 0) throw new HttpError(400, "energy: не может быть отрицательной");
  for (const key of [
    "shield",
    "armor",
    "selfRegen",
    "shieldRegen",
    "speed",
    "turnSpeed",
    "range",
  ] as const) {
    const value = item[key];
    if (value !== undefined && !Number.isFinite(value)) {
      throw new HttpError(400, `${key}: должно быть числом`);
    }
  }

  const factions = await readFactions();
  if (!factions.some((faction) => faction.id === item.faction)) {
    throw new HttpError(400, `Неизвестная фракция «${item.faction}»`);
  }
  const tags = await readTags();
  const tagMap = new Map(tags.map((tag) => [tag.id, tag]));
  const cardTagGroups = new Set<string>(CARD_TAG_GROUPS);
  const weaponTagGroups = new Set<string>(WEAPON_TAG_GROUPS);
  for (const tag of item.tags ?? []) {
    const entry = tagMap.get(tag);
    if (!entry) throw new HttpError(400, `Незарегистрированный тег «${tag}»`);
    if (!cardTagGroups.has(entry.group)) {
      throw new HttpError(400, `Тег «${tag}» не обычный тег карточки`);
    }
  }
  for (const [index, weapon] of (item.weapons ?? []).entries()) {
    if (!(weapon.fireDelay > 0)) {
      throw new HttpError(400, `weapons.${index}.fireDelay: должно быть больше нуля`);
    }
    if (!Number.isInteger(weapon.count) || weapon.count < 1) {
      throw new HttpError(400, `weapons.${index}.count: целое число больше нуля`);
    }
    if (!Number.isInteger(weapon.projectileCount ?? 1) || (weapon.projectileCount ?? 1) < 1) {
      throw new HttpError(400, `weapons.${index}.projectileCount: целое число больше нуля`);
    }
    if (!Number.isFinite(weapon.projectileDelay ?? 0) || (weapon.projectileDelay ?? 0) < 0) {
      throw new HttpError(400, `weapons.${index}.projectileDelay: число не меньше нуля`);
    }
    if (
      weapon.armourIgnoreAmount !== undefined &&
      (!Number.isFinite(weapon.armourIgnoreAmount) || weapon.armourIgnoreAmount < 0)
    ) {
      throw new HttpError(400, `weapons.${index}.armourIgnoreAmount: число не меньше нуля`);
    }
    if (
      weapon.areaDamage !== undefined &&
      (!Number.isFinite(weapon.areaDamage) || weapon.areaDamage < 0)
    ) {
      throw new HttpError(400, `weapons.${index}.areaDamage: число не меньше нуля`);
    }
    if (weapon.warmup !== undefined && (!Number.isFinite(weapon.warmup) || weapon.warmup < 0)) {
      throw new HttpError(400, `weapons.${index}.warmup: число не меньше нуля`);
    }
    if (
      weapon.minRange !== undefined &&
      (!Number.isFinite(weapon.minRange) || weapon.minRange < 0)
    ) {
      throw new HttpError(400, `weapons.${index}.minRange: число не меньше нуля`);
    }
    for (const tag of weapon.tags ?? []) {
      const entry = tagMap.get(tag);
      if (!entry) throw new HttpError(400, `Оружие ${index + 1}: неизвестный тег «${tag}»`);
      if (!weaponTagGroups.has(entry.group)) {
        throw new HttpError(400, `Оружие ${index + 1}: тег «${tag}» не из групп weapon/sector`);
      }
    }
  }
  if (item.builder) {
    for (const tag of item.builder.healTags ?? []) {
      const entry = tagMap.get(tag);
      if (!entry) throw new HttpError(400, `Строитель: неизвестный тег «${tag}»`);
      if (!cardTagGroups.has(entry.group)) {
        throw new HttpError(400, `Строитель: тег «${tag}» не обычный тег карточки`);
      }
    }
  }
  const units = await readItems<Card>("units");
  const unitIds = new Set(units.map((unit) => unit.id));
  for (const [index, factory] of (item.factories ?? []).entries()) {
    if (!(factory.buildSpeed > 0)) {
      throw new HttpError(400, `factories.${index}.buildSpeed: должно быть больше нуля`);
    }
    for (const unitId of factory.producedUnits ?? []) {
      if (!unitIds.has(unitId)) {
        throw new HttpError(400, `Завод ${index + 1}: неизвестный юнит «${unitId}»`);
      }
    }
  }
  for (const [index, transport] of (item.transports ?? []).entries()) {
    if (!Number.isInteger(transport.seats) || transport.seats < 0) {
      throw new HttpError(400, `transports.${index}.seats: целое число не меньше нуля`);
    }
    for (const tag of transport.cargoTags ?? []) {
      const entry = tagMap.get(tag);
      if (!entry) throw new HttpError(400, `Транспорт ${index + 1}: неизвестный тег «${tag}»`);
      if (!cardTagGroups.has(entry.group)) {
        throw new HttpError(400, `Транспорт ${index + 1}: тег «${tag}» не обычный тег карточки`);
      }
    }
  }

  const buildings = await readItems<Card>("buildings");
  const buildingIds = new Set(buildings.map((building) => building.id));
  for (const buildingId of item.builder?.buildings ?? []) {
    if (!buildingIds.has(buildingId)) {
      throw new HttpError(400, `Строитель: неизвестное здание «${buildingId}»`);
    }
  }
  const misc = await readItems<Card>("misc");
  const allCards = [...units, ...buildings, ...misc];
  const allCardIds = new Set(allCards.map((card) => card.id));
  for (const target of item.upgrade?.units ?? []) {
    if (target === item.id) {
      throw new HttpError(400, "Улучшение не может вести в саму карточку");
    }
    if (!allCardIds.has(target)) {
      throw new HttpError(400, `Улучшение: неизвестная карточка «${target}»`);
    }
  }
  const other = allCards.find((card) => card.id === item.id && card.id !== originalId);
  if (other) throw new HttpError(409, `id «${item.id}» уже используется`);
  if (originalId && originalId !== item.id) {
    const refs = await checkCardIdReferences(originalId);
    if (refs.length > 0) {
      throw new HttpError(
        409,
        `Нельзя переименовать: id используется в карточках ${refs.slice(0, 5).join(", ")}`,
      );
    }
  }

  let image = item.image;
  if (image === undefined) {
    const fallback = path.join(PUBLIC_ROOT, "img/database", `${item.id}.avif`);
    const oldFallback =
      originalId && originalId !== item.id
        ? path.join(PUBLIC_ROOT, "img/database", `${originalId}.avif`)
        : null;
    if (!(await fileExists(fallback)) && !(oldFallback && (await fileExists(oldFallback)))) {
      image = "";
    }
  }
  if (image !== undefined && image !== "") {
    const target = path.resolve(PUBLIC_ROOT, image.replace(/^\/+/, ""));
    if (!isInside(PUBLIC_ROOT, target))
      throw new HttpError(400, "image: путь выходит за пределы public/");
    if (!(await fileExists(target)))
      throw new HttpError(400, `image: файл public/${image} не найден`);
  }
  item.image = image?.replace(/^\/+/, "");

  const miniIcon = item.miniIcon === "" ? "" : item.miniIcon?.replace(/^\/+/, "") || undefined;
  if (miniIcon) {
    const target = path.resolve(PUBLIC_ROOT, miniIcon);
    if (!isInside(path.join(PUBLIC_ROOT, "img/database/mini"), target)) {
      throw new HttpError(400, "miniIcon: путь должен вести в public/img/database/mini");
    }
    if (!(await fileExists(target))) {
      throw new HttpError(400, `miniIcon: файл public/${miniIcon} не найден`);
    }
  }
  item.miniIcon = miniIcon;

  const parsed = COLLECTION_SCHEMAS[name].safeParse(cardPayload(item));
  if (!parsed.success) {
    throw new HttpError(400, "Проверьте поля карточки", zodMessages(name, parsed.error));
  }

  /* Переносим файл только после успешной валидации, чтобы ошибка схемы
     не оставила JSON со старым id, а картинку — с новым именем. */
  if (originalId && originalId !== item.id) {
    await moveCardImage(originalId, item.id, item);
    if (item.image !== parsed.data.image) {
      if (item.image === undefined) delete parsed.data.image;
      else parsed.data.image = item.image;
    }
    if (item.miniIcon !== parsed.data.miniIcon) {
      if (item.miniIcon === undefined) delete parsed.data.miniIcon;
      else parsed.data.miniIcon = item.miniIcon;
    }
  }
  return parsed.data;
}

async function validateFaction(item: Faction, originalId: string | undefined): Promise<Faction> {
  item.id = item.id.trim();
  item.color = item.color.trim();
  item.emblem = item.emblem
    .trim()
    .replace(/^\/+/, "")
    .replace(/^src\//, "");
  item.lore = item.lore.trim();
  if (typeof item.subfaction === "string") {
    const subfaction = item.subfaction.trim();
    if (subfaction) item.subfaction = subfaction;
    else delete item.subfaction;
  }
  if (!isSlug(item.id)) throw new HttpError(400, "id: только латиница, цифры и дефис");
  if (!/^#[0-9a-f]{6}$/i.test(item.color)) throw new HttpError(400, "color: нужен формат #rrggbb");

  const factions = await readFactions();
  const current = originalId ? factions.find((faction) => faction.id === originalId) : undefined;
  item.order = current?.order ?? nextOrder(factions);
  if (factions.some((faction) => faction.id === item.id && faction.id !== originalId)) {
    throw new HttpError(409, `Фракция «${item.id}» уже существует`);
  }
  if (originalId && originalId !== item.id) {
    const refs = await checkCardReferences(originalId, "faction");
    if (refs.length > 0) {
      throw new HttpError(
        409,
        `Нельзя переименовать: фракция используется карточками ${refs.slice(0, 5).join(", ")}`,
      );
    }
    const children = factions.filter((faction) => faction.subfaction === originalId);
    if (children.length > 0) {
      throw new HttpError(
        409,
        `Нельзя переименовать: на фракцию ссылаются подфракции ${children
          .slice(0, 5)
          .map((faction) => faction.id)
          .join(", ")}`,
      );
    }
  }
  const emblemFile = path.resolve(SRC_ROOT, item.emblem);
  if (!isInside(path.join(SRC_ROOT, "assets/img/factions"), emblemFile)) {
    throw new HttpError(400, "emblem: путь должен вести в src/assets/img/factions");
  }
  if (!(await fileExists(emblemFile))) {
    throw new HttpError(400, `emblem: файл не найден (${item.emblem})`);
  }

  if (typeof item.subfaction === "string") {
    if (item.subfaction === item.id) {
      throw new HttpError(400, "subfaction: фракция не может быть родителем самой себе");
    }
    if (!factions.some((faction) => faction.id === item.subfaction)) {
      throw new HttpError(400, `subfaction: неизвестная фракция «${item.subfaction}»`);
    }
    const seen = new Set<string>([item.id]);
    let parentId: string | undefined = item.subfaction;
    while (parentId) {
      if (seen.has(parentId)) {
        throw new HttpError(400, "subfaction: обнаружен цикл родительских фракций");
      }
      seen.add(parentId);
      const parent = factions.find((faction) => faction.id === parentId);
      parentId = typeof parent?.subfaction === "string" ? parent.subfaction : undefined;
    }
  }

  const parsed = COLLECTION_SCHEMAS.factions.safeParse(factionPayload(item));
  if (!parsed.success) {
    throw new HttpError(400, "Проверьте поля фракции", zodMessages("faction", parsed.error));
  }
  return parsed.data;
}

async function validateTag(item: Tag, originalId: string | undefined): Promise<Tag> {
  item.id = item.id.trim();
  if (!isTagId(item.id)) {
    throw new HttpError(400, "id: латиница, цифры, дефис, подчёркивание и +");
  }
  const parsed = COLLECTION_SCHEMAS.tags.safeParse(tagPayload(item));
  if (!parsed.success) {
    throw new HttpError(400, "Проверьте поля тега", zodMessages("tag", parsed.error));
  }
  const tags = await readTags();
  if (tags.some((tag) => tag.id === item.id && tag.id !== originalId)) {
    throw new HttpError(409, `Тег «${item.id}» уже существует`);
  }
  if (originalId && originalId !== item.id) {
    const refs = await checkCardReferences(originalId, "tag");
    if (refs.length > 0) {
      throw new HttpError(
        409,
        `Нельзя переименовать: тег используется карточками ${refs.slice(0, 5).join(", ")}`,
      );
    }
  }
  return parsed.data;
}

async function validateSection(item: Section, originalId: string | undefined): Promise<Section> {
  item.id = item.id.trim();
  if (!isSlug(item.id)) throw new HttpError(400, "id: только латиница, цифры и дефис");
  const sections = await readSections();
  const current = originalId ? sections.find((section) => section.id === originalId) : undefined;
  item.order = current?.order ?? nextOrder(sections);
  const parsed = COLLECTION_SCHEMAS.sections.safeParse(sectionPayload(item));
  if (!parsed.success) {
    throw new HttpError(400, "Проверьте поля раздела", zodMessages("section", parsed.error));
  }
  if (sections.some((section) => section.id === item.id && section.id !== originalId)) {
    throw new HttpError(409, `Раздел «${item.id}» уже существует`);
  }
  if (originalId && originalId !== item.id && (await checkSectionArticles(originalId))) {
    throw new HttpError(409, "Нельзя переименовать раздел, пока в нём есть статьи");
  }
  return parsed.data;
}

function ensureUniqueId(
  items: { id: string }[],
  id: string,
  originalId: string | undefined,
  label: string,
): void {
  if (items.some((item) => item.id === id && item.id !== originalId)) {
    throw new HttpError(409, `${label} «${id}» уже существует`);
  }
}

function cleanOptionalText(value: { ru?: string; en?: string } | undefined) {
  return cleanText(value);
}

async function validateMap(item: MapItem, originalId: string | undefined): Promise<MapItem> {
  item.id = item.id.trim();
  if (!isSlug(item.id)) throw new HttpError(400, "id: только латиница, цифры и дефис");
  item.image = item.image?.trim().replace(/^\/+/, "") || undefined;
  item.download = item.download?.trim() || undefined;
  const maps = await readItems<MapItem>("maps");
  const current = originalId ? maps.find((map) => map.id === originalId) : undefined;
  item.order = current?.order ?? nextOrder(maps);
  const payload = {
    ...item,
    order: item.order,
    name: cleanText(item.name),
    desc: cleanText(item.desc),
    size: cleanOptionalText(item.size),
    mode: cleanOptionalText(item.mode),
    author: cleanOptionalText(item.author),
  };
  if (item.image) {
    const target = path.resolve(PUBLIC_ROOT, item.image);
    if (!isInside(PUBLIC_ROOT, target)) {
      throw new HttpError(400, "image: путь выходит за пределы public/");
    }
    if (!(await fileExists(target))) {
      throw new HttpError(400, `image: файл public/${item.image} не найден`);
    }
  }
  const parsed = COLLECTION_SCHEMAS.maps.safeParse(payload);
  if (!parsed.success) {
    throw new HttpError(400, "Проверьте поля карты", zodMessages("map", parsed.error));
  }
  ensureUniqueId(maps, item.id, originalId, "Карта");
  return parsed.data;
}

async function validateGallery(
  item: GalleryItemData,
  originalId: string | undefined,
): Promise<GalleryItemData> {
  item.id = item.id.trim();
  if (!isSlug(item.id)) throw new HttpError(400, "id: только латиница, цифры и дефис");
  item.image = (item.image ?? "")
    .trim()
    .replace(/^\/+/, "")
    .replace(/^src\//, "");
  const gallery = await readItems<GalleryItemData>("gallery");
  const current = originalId ? gallery.find((entry) => entry.id === originalId) : undefined;
  item.order = current?.order ?? nextOrder(gallery);
  const target = path.resolve(SRC_ROOT, item.image);
  if (!isInside(path.join(SRC_ROOT, "assets/img/gallery"), target)) {
    throw new HttpError(400, "image: путь должен вести в src/assets/img/gallery");
  }
  if (!(await fileExists(target))) {
    throw new HttpError(400, `image: файл src/${item.image} не найден`);
  }
  const parsed = COLLECTION_SCHEMAS.gallery.safeParse({
    ...item,
    order: item.order,
    caption: cleanText(item.caption),
  });
  if (!parsed.success) {
    throw new HttpError(400, "Проверьте поля галереи", zodMessages("gallery", parsed.error));
  }
  ensureUniqueId(gallery, item.id, originalId, "Скриншот");
  return parsed.data;
}

async function validateVideo(item: VideoItem, originalId: string | undefined): Promise<VideoItem> {
  item.id = item.id.trim();
  if (!isSlug(item.id)) throw new HttpError(400, "id: только латиница, цифры и дефис");
  const youtubeId = extractYouTubeId(item.youtubeId ?? "");
  if (!youtubeId) {
    throw new HttpError(400, "youtubeId: укажите корректный YouTube ID или ссылку");
  }
  item.youtubeId = youtubeId;

  const videos = await readItems<VideoItem>("videos");
  const current = originalId ? videos.find((video) => video.id === originalId) : undefined;
  item.order = current?.order ?? nextOrder(videos);

  let title = cleanText(item.title);
  let date = item.date?.trim() || undefined;
  const youtubeChanged = current !== undefined && current.youtubeId !== youtubeId;
  const titleUnchanged =
    current !== undefined &&
    title !== undefined &&
    title.ru === current.title.ru &&
    (title.en ?? title.ru) === (current.title.en ?? current.title.ru);
  const dateUnchanged = current !== undefined && date === current.date;
  const dateNeedsRefresh = youtubeChanged && dateUnchanged;

  if (!title || !date || dateNeedsRefresh) {
    try {
      const metadata = await fetchYouTubeMetadata(youtubeId);
      item.youtubeId = metadata.youtubeId;
      if (!title || titleUnchanged) {
        title = { ru: metadata.title, en: metadata.title };
      }
      if (!date || youtubeChanged) date = metadata.date;
    } catch (error) {
      if (!title) throw error;
      if (!date || dateNeedsRefresh) date = todayIso();
    }
  }

  const parsed = COLLECTION_SCHEMAS.videos.safeParse({
    ...item,
    order: item.order,
    title,
    desc: cleanOptionalText(item.desc),
    date,
  });
  if (!parsed.success) {
    throw new HttpError(400, "Проверьте поля видео", zodMessages("video", parsed.error));
  }
  ensureUniqueId(videos, item.id, originalId, "Видео");
  return parsed.data;
}

async function validateFeat(item: FeatItem, originalId: string | undefined): Promise<FeatItem> {
  item.id = item.id.trim();
  if (!isSlug(item.id)) throw new HttpError(400, "id: только латиница, цифры и дефис");
  item.image = item.image?.trim().replace(/^\/+/, "") || undefined;
  if (item.image) {
    const target = path.resolve(PUBLIC_ROOT, item.image);
    if (!isInside(PUBLIC_ROOT, target)) {
      throw new HttpError(400, "image: путь выходит за пределы public/");
    }
    if (!(await fileExists(target))) {
      throw new HttpError(400, `image: файл public/${item.image} не найден`);
    }
  }
  const unitIds = [...new Set(stringArray(item.unitIds))];
  if (unitIds.length > 0) {
    const units = await readItems<Card>("units");
    const known = new Set(units.map((unit) => unit.id));
    for (const unitId of unitIds) {
      if (!known.has(unitId)) throw new HttpError(400, `unitIds: неизвестный юнит «${unitId}»`);
    }
  }
  const commanderId = item.commanderId?.trim() || undefined;
  if (commanderId) {
    const ratings = await readItems<RatingEntry>("ratings");
    if (!ratings.some((entry) => entry.id === commanderId)) {
      throw new HttpError(400, `commanderId: неизвестная запись рейтинга «${commanderId}»`);
    }
  }
  const feats = await readItems<FeatItem>("feats");
  const current = originalId ? feats.find((feat) => feat.id === originalId) : undefined;
  item.order = current?.order ?? nextOrder(feats);
  const parsed = COLLECTION_SCHEMAS.feats.safeParse({
    ...item,
    order: item.order,
    name: cleanText(item.name),
    desc: cleanText(item.desc),
    unitIds,
    commanderId,
    combatNumber: item.combatNumber?.trim() || undefined,
  });
  if (!parsed.success) {
    throw new HttpError(400, "Проверьте поля подвига", zodMessages("feat", parsed.error));
  }
  ensureUniqueId(feats, item.id, originalId, "Подвиг");
  return parsed.data;
}

function cleanNewsLink(value: NewsItem["link"]): NewsItem["link"] | undefined {
  if (!value) return undefined;
  if (typeof value === "string") return value.trim() || undefined;
  return cleanText(value) as NewsItem["link"];
}

async function validateNews(item: NewsItem, originalId: string | undefined): Promise<NewsItem> {
  item.id = item.id.trim();
  if (!isSlug(item.id)) throw new HttpError(400, "id: только латиница, цифры и дефис");
  if (!isRealDate(item.date)) throw new HttpError(400, "date: нужна дата YYYY-MM-DD");
  const news = await readItems<NewsItem>("news");
  const current = originalId ? news.find((entry) => entry.id === originalId) : undefined;
  item.order = current?.order ?? nextOrder(news);
  const parsed = COLLECTION_SCHEMAS.news.safeParse({
    ...item,
    order: item.order,
    title: cleanText(item.title),
    text: cleanText(item.text),
    link: cleanNewsLink(item.link),
    featured: Boolean(item.featured),
    draft: Boolean(item.draft),
  });
  if (!parsed.success) {
    throw new HttpError(400, "Проверьте поля новости", zodMessages("news", parsed.error));
  }
  ensureUniqueId(news, item.id, originalId, "Новость");
  return parsed.data;
}

async function moveCardImage(oldId: string, newId: string, item: Card): Promise<void> {
  const oldDefault = path.join(PUBLIC_ROOT, "img/database", `${oldId}.avif`);
  const newDefault = path.join(PUBLIC_ROOT, "img/database", `${newId}.avif`);
  if (item.image === undefined || item.image === "") {
    if ((await fileExists(oldDefault)) && !(await fileExists(newDefault))) {
      await fs.rename(oldDefault, newDefault);
    }
    return;
  }
  const normalized = item.image.replace(/^\/+/, "");
  if (normalized.startsWith(`img/database/${oldId}.`)) {
    const next = `img/database/${newId}${normalized.slice(`img/database/${oldId}`.length)}`;
    const oldFile = path.join(PUBLIC_ROOT, normalized);
    const newFile = path.join(PUBLIC_ROOT, next);
    if ((await fileExists(oldFile)) && !(await fileExists(newFile))) {
      await fs.rename(oldFile, newFile);
      item.image = next;
    }
  }

  const oldMini = path.join(PUBLIC_ROOT, "img/database/mini", `${oldId}.avif`);
  const newMini = path.join(PUBLIC_ROOT, "img/database/mini", `${newId}.avif`);
  if ((await fileExists(oldMini)) && !(await fileExists(newMini))) {
    await fs.mkdir(path.dirname(newMini), { recursive: true });
    await fs.rename(oldMini, newMini);
    if (item.miniIcon?.replace(/^\/+/, "") === `img/database/mini/${oldId}.avif`) {
      item.miniIcon = `img/database/mini/${newId}.avif`;
    }
  }
}

/** Убирает тег из карточки: из обычных тегов, тегов оружия, лечения и трюма. */
export function stripTagFromCard(card: Card, tagId: string): Card | null {
  let changed = false;
  const withoutTag = (ids: string[]): string[] => {
    if (!ids.includes(tagId)) return ids;
    changed = true;
    return ids.filter((id) => id !== tagId);
  };

  const tags = withoutTag(card.tags ?? []);
  const weapons = card.weapons?.map((weapon) => {
    const weaponTags = withoutTag(weapon.tags ?? []);
    return weaponTags === weapon.tags ? weapon : { ...weapon, tags: weaponTags };
  });
  let builder = card.builder;
  if (builder) {
    const healTags = withoutTag(builder.healTags ?? []);
    if (healTags !== builder.healTags) builder = { ...builder, healTags };
  }
  const transports = card.transports?.map((transport) => {
    const cargoTags = withoutTag(transport.cargoTags ?? []);
    return cargoTags === transport.cargoTags ? transport : { ...transport, cargoTags };
  });

  if (!changed) return null;
  return {
    ...card,
    tags,
    ...(weapons ? { weapons } : {}),
    ...(builder ? { builder } : {}),
    ...(transports ? { transports } : {}),
  };
}

/** Удаляет тег из всех карточек и сохраняет файлы с минимальным diff. */
async function stripTagFromCards(tagId: string): Promise<number> {
  let updated = 0;
  for (const name of ["units", "buildings", "misc"] as const) {
    const file = collectionPath(name);
    const raw = await readText(file);
    const cards = await readItems<Card>(name);
    let nextRaw = raw;
    let touched = false;
    for (const card of cards) {
      const next = stripTagFromCard(card, tagId);
      if (!next) continue;
      nextRaw = updateJsonItem(
        nextRaw,
        name,
        next as unknown as { id: string; [key: string]: unknown },
      );
      touched = true;
      updated += 1;
    }
    if (touched) await atomicWrite(file, nextRaw);
  }
  return updated;
}

async function checkCardReferences(id: string, kind: "faction" | "tag"): Promise<string[]> {
  const cards = [
    ...(await readItems<Card>("units")),
    ...(await readItems<Card>("buildings")),
    ...(await readItems<Card>("misc")),
  ];
  return cards
    .filter((card) => {
      if (kind === "faction") return card.faction === id;
      return (
        (card.tags ?? []).includes(id) ||
        (card.weapons ?? []).some((weapon) => (weapon.tags ?? []).includes(id)) ||
        (card.builder?.healTags ?? []).includes(id) ||
        (card.transports ?? []).some((transport) => (transport.cargoTags ?? []).includes(id))
      );
    })
    .map((card) => card.id);
}

async function checkCardIdReferences(id: string): Promise<string[]> {
  const cards = [
    ...(await readItems<Card>("units")),
    ...(await readItems<Card>("buildings")),
    ...(await readItems<Card>("misc")),
  ];
  return cards
    .filter(
      (card) =>
        (card.factories ?? []).some((factory) => (factory.producedUnits ?? []).includes(id)) ||
        (card.builder?.buildings ?? []).includes(id) ||
        (card.upgrade?.units ?? []).includes(id),
    )
    .map((card) => card.id);
}

async function checkSectionArticles(id: string): Promise<boolean> {
  for (const lang of ["ru", "en"] as const) {
    const dir = path.join(SITE_ROOT, "src/content/wiki", lang, id);
    try {
      const entries = await fs.readdir(dir, { withFileTypes: true });
      if (entries.some((entry) => entry.isFile() && entry.name.endsWith(".md"))) return true;
    } catch {
      // папки может не быть
    }
  }
  return false;
}

export async function listCollection(name: CollectionName): Promise<CollectionItem[]> {
  return readItems<CollectionItem>(name);
}

export async function getCollectionItem(name: CollectionName, id: string): Promise<CollectionItem> {
  const items = await readItems<CollectionItem>(name);
  const item = items.find((entry) => entry.id === id);
  if (!item) throw new HttpError(404, `Запись «${id}» не найдена`);
  return item;
}

export async function saveCollectionItem(
  name: CollectionName,
  item: CollectionItem,
  originalId?: string,
): Promise<{ item: CollectionItem; validation: ReturnType<typeof runValidation> }> {
  if (name === "ratings") {
    throw new HttpError(
      403,
      "Рейтинг обновляется автоматически из Google Sheets и не редактируется вручную",
    );
  }
  if (item === null || typeof item !== "object") throw new HttpError(400, "Нет данных записи");
  const items = await readItems<CollectionItem>(name);
  const index = originalId ? items.findIndex((entry) => entry.id === originalId) : -1;
  if (originalId && index === -1) throw new HttpError(404, `Запись «${originalId}» не найдена`);

  let normalized: Record<string, unknown>;
  switch (name) {
    case "units":
    case "buildings":
    case "misc":
      normalized = (await validateCard(name, item as Card, originalId)) as unknown as Record<
        string,
        unknown
      >;
      break;
    case "factions":
      normalized = (await validateFaction(item as Faction, originalId)) as unknown as Record<
        string,
        unknown
      >;
      break;
    case "tags":
      normalized = (await validateTag(item as Tag, originalId)) as unknown as Record<
        string,
        unknown
      >;
      break;
    case "sections":
      normalized = (await validateSection(item as Section, originalId)) as unknown as Record<
        string,
        unknown
      >;
      break;
    case "maps":
      normalized = (await validateMap(item as MapItem, originalId)) as unknown as Record<
        string,
        unknown
      >;
      break;
    case "gallery":
      normalized = (await validateGallery(
        item as GalleryItemData,
        originalId,
      )) as unknown as Record<string, unknown>;
      break;
    case "videos":
      normalized = (await validateVideo(item as VideoItem, originalId)) as unknown as Record<
        string,
        unknown
      >;
      break;
    case "feats":
      normalized = (await validateFeat(item as FeatItem, originalId)) as unknown as Record<
        string,
        unknown
      >;
      break;
    case "news":
      normalized = (await validateNews(item as NewsItem, originalId)) as unknown as Record<
        string,
        unknown
      >;
      break;
    default:
      throw new HttpError(400, "Неизвестная коллекция");
  }

  const file = collectionPath(name);
  const raw = await readText(file);
  const current = index >= 0 ? (items[index] as unknown as Record<string, unknown>) : undefined;
  const payload = current ? orderLike(current, normalized) : normalized;

  /* Не теряем необязательные поля, которых ещё нет в Zod-схеме. */
  if (current) {
    const known = new Set(Object.keys(COLLECTION_SCHEMAS[name].shape));
    for (const [key, value] of Object.entries(current)) {
      if (!known.has(key)) payload[key] = value;
    }
  }

  if (
    originalId &&
    originalId === (payload as { id: string }).id &&
    current &&
    isDeepStrictEqual(current, payload)
  ) {
    return {
      item: current as unknown as CollectionItem,
      validation: runValidation(),
    };
  }

  const nextRaw = updateJsonItem(raw, name, payload as unknown as { id: string }, originalId);
  await atomicWrite(file, nextRaw);

  return {
    item: payload as unknown as CollectionItem,
    validation: runValidation(),
  };
}

export async function reorderCollection(
  name: CollectionName,
  ids: string[],
): Promise<{
  items: CollectionItem[];
  validation: ReturnType<typeof runValidation>;
}> {
  if (!isOrderedCollection(name)) {
    throw new HttpError(400, "У этой коллекции нет автоматического порядка");
  }
  const items = await readItems<CollectionItem>(name);
  const expected = new Set(items.map((item) => item.id));
  if (
    ids.length !== items.length ||
    new Set(ids).size !== ids.length ||
    ids.some((id) => !expected.has(id))
  ) {
    throw new HttpError(400, "Список id не совпадает с коллекцией");
  }

  const file = collectionPath(name);
  const raw = await readText(file);
  let nextRaw = raw;
  for (const [index, id] of ids.entries()) {
    const item = items.find((entry) => entry.id === id);
    if (!item) continue;
    const order = index + 1;
    if ("order" in item && item.order === order) continue;
    nextRaw = updateJsonItem(nextRaw, name, {
      ...(item as unknown as Record<string, unknown>),
      id: item.id,
      order,
    });
  }
  if (nextRaw !== raw) await atomicWrite(file, nextRaw);
  return {
    items: await readItems<CollectionItem>(name),
    validation: runValidation(),
  };
}

export async function deleteCollectionItem(
  name: CollectionName,
  id: string,
): Promise<ReturnType<typeof runValidation>> {
  if (name === "ratings") {
    throw new HttpError(
      403,
      "Рейтинг обновляется автоматически из Google Sheets и не редактируется вручную",
    );
  }
  const items = await readItems<CollectionItem>(name);
  const index = items.findIndex((entry) => entry.id === id);
  if (index === -1) throw new HttpError(404, `Запись «${id}» не найдена`);

  if (name === "factions") {
    const refs = await checkCardReferences(id, "faction");
    if (refs.length > 0) {
      throw new HttpError(409, `Фракция используется карточками: ${refs.slice(0, 5).join(", ")}`);
    }
    const children = (await readFactions()).filter((faction) => faction.subfaction === id);
    if (children.length > 0) {
      throw new HttpError(
        409,
        `На фракцию ссылаются подфракции: ${children
          .slice(0, 5)
          .map((faction) => faction.id)
          .join(", ")}`,
      );
    }
  }
  if (name === "tags") {
    // Тег удаляется вместе со ссылками на него во всех карточках.
    await stripTagFromCards(id);
  }
  if (name === "units" || name === "buildings" || name === "misc") {
    const refs = await checkCardIdReferences(id);
    if (refs.length > 0) {
      throw new HttpError(
        409,
        `Карточка используется в других карточках: ${refs.slice(0, 5).join(", ")}`,
      );
    }
  }
  if (name === "sections" && (await checkSectionArticles(id))) {
    throw new HttpError(409, `В разделе «${id}» ещё есть статьи`);
  }

  const item = items[index] as CollectionItem;
  items.splice(index, 1);

  const file = collectionPath(name);
  const raw = await readText(file);
  await atomicWrite(file, deleteJsonItem(raw, name, id));

  if (name === "units" || name === "buildings" || name === "misc") {
    const card = item as Card;
    const imageRoot = path.join(PUBLIC_ROOT, "img/database");
    const image = card.image?.replace(/^\/+/, "");
    const target = image?.startsWith("img/database/")
      ? path.resolve(PUBLIC_ROOT, image)
      : image === undefined
        ? path.join(imageRoot, `${card.id}.avif`)
        : null;
    if (target && isInside(imageRoot, target)) {
      await fs.rm(target, { force: true });
    }
    const miniRoot = path.join(imageRoot, "mini");
    const mini = card.miniIcon?.replace(/^\/+/, "");
    const miniTarget = mini
      ? path.resolve(PUBLIC_ROOT, mini)
      : path.join(miniRoot, `${card.id}.avif`);
    if (isInside(miniRoot, miniTarget)) {
      await fs.rm(miniTarget, { force: true });
    }
  }
  if (name === "maps" || name === "feats") {
    const data = item as MapItem | FeatItem;
    const folder = name === "maps" ? "maps" : "feats";
    const root = path.join(PUBLIC_ROOT, `img/${folder}`);
    const image = data.image?.replace(/^\/+/, "");
    const relative = image ?? `img/${folder}/${data.id}.avif`;
    const target = path.resolve(PUBLIC_ROOT, relative);
    const usedElsewhere = items.some((other) => {
      const value = (other as MapItem | FeatItem).image?.replace(/^\/+/, "");
      return (value ?? `img/${folder}/${other.id}.avif`) === relative;
    });
    if (!usedElsewhere && isInside(root, target)) {
      await fs.rm(target, { force: true });
    }
  }
  // Картинку галереи не удаляем: один файл может использоваться несколькими
  // записями, а Astro всё равно не хранит ссылки на неё в JSON автоматически.

  return runValidation();
}
