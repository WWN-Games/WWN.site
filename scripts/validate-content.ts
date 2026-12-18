/* ============================================================================
   WWN — валидация контента вики и данных базы.
   Запуск: node scripts/validate-content.ts (exit 1 при любой ошибке).
   Те же проверки гоняет tests/unit/content.test.ts через validateContent().
   ============================================================================ */

import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import type { ZodType } from "astro/zod";
import { COLLECTION_SCHEMAS } from "../src/lib/collections.ts";
import { CARD_TAG_GROUPS, WEAPON_TAG_GROUPS } from "../src/lib/content-constants.ts";
import { parseArticleFrontMatter } from "../src/lib/frontmatter.ts";
import { homeSchema, type WikiFrontMatter, wikiSchema } from "../src/lib/schemas.ts";
import { expectedWeaponEnglishName } from "../src/lib/weapon-fields.ts";

const ROOT = path.resolve(import.meta.dirname, "..");
const WIKI_DIR = path.join(ROOT, "src", "content", "wiki");
const TUTORIALS_DIR = path.join(ROOT, "src", "content", "tutorials");
const DATA_DIR = path.join(ROOT, "src", "data");
const PUBLIC_DIR = path.join(ROOT, "public");

const LANGS = ["ru", "en"] as const;
type Lang = (typeof LANGS)[number];

interface Article {
  file: string;
  lang: Lang;
  collection: "wiki" | "tutorials";
  section: string;
  slug: string;
  dir: string;
  data: WikiFrontMatter;
  body: string;
}

function relative(file: string): string {
  return path.relative(ROOT, file).split(path.sep).join("/");
}

function listFiles(dir: string, extension: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...listFiles(full, extension));
    else if (entry.isFile() && entry.name.endsWith(extension)) files.push(full);
  }
  return files.toSorted((a, b) => a.localeCompare(b));
}

/** Убирает блоки кода и инлайн-код: там ссылки и картинки не рендерятся. */
function stripCode(body: string): string {
  return body
    .replace(/^```[\s\S]*?^```[ \t]*$/gm, "")
    .replace(/^~~~[\s\S]*?^~~~[ \t]*$/gm, "")
    .replace(/`[^`\n]*`/g, "");
}

/** «../lore/history.md» + раздел → «lore/history»; null — если ссылка не внутренняя. */
function resolveMarkdownLink(raw: string, lang: Lang, dir: string): string | null {
  if (/^[a-z][a-z0-9+.-]*:/i.test(raw) || raw.startsWith("/")) return null;
  const url = new URL(raw, `https://wwn.local/content/${lang}/${dir}/article.md`);
  const prefix = `/content/${lang}/`;
  if (!url.pathname.startsWith(prefix)) return null;
  return url.pathname.slice(prefix.length).replace(/\.md$/i, "");
}

/** Проверка, что путь не выходит за пределы базовой директории. */
function isPathSafe(target: string, base: string): boolean {
  const relative = path.relative(base, target);
  return !relative.startsWith("..") && !path.isAbsolute(relative);
}

function loadJson(file: string, errors: string[]): unknown {
  const full = path.join(DATA_DIR, file);
  try {
    return JSON.parse(readFileSync(full, "utf8")) as unknown;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    errors.push(`src/data/${file}: не удалось прочитать JSON (${message})`);
    return null;
  }
}

function arrayOf(value: unknown, key: string, file: string, errors: string[]): unknown[] {
  if (value === null || typeof value !== "object" || !(key in value)) {
    errors.push(`src/data/${file}: нет массива «${key}»`);
    return [];
  }
  const items = (value as Record<string, unknown>)[key];
  if (!Array.isArray(items)) {
    errors.push(`src/data/${file}: «${key}» — не массив`);
    return [];
  }
  return items;
}

function parseItems<T>(file: string, items: unknown[], schema: ZodType<T>, errors: string[]): T[] {
  const result: T[] = [];
  items.forEach((item, index) => {
    const parsed = schema.safeParse(item);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const where = issue.path.length > 0 ? `.${issue.path.map(String).join(".")}` : "";
        errors.push(`src/data/${file}[${index}]${where}: ${issue.message}`);
      }
      return;
    }
    result.push(parsed.data);
  });
  return result;
}

function uniqueIds<T extends { id: string }>(
  file: string,
  items: T[],
  errors: string[],
): Map<string, T> {
  const map = new Map<string, T>();
  for (const item of items) {
    if (map.has(item.id)) errors.push(`src/data/${file}: дублирующийся id «${item.id}»`);
    else map.set(item.id, item);
  }
  return map;
}

/** Все проверки контента и данных; пустой массив — всё в порядке. */
export function validateContent(): string[] {
  const errors: string[] = [];

  // --- настройки главной ------------------------------------------------------
  const homeValue = loadJson("home.json", errors);
  if (homeValue !== null) {
    const parsed = homeSchema.safeParse(homeValue);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const where = issue.path.length > 0 ? `.${issue.path.map(String).join(".")}` : "";
        errors.push(`src/data/home.json${where}: ${issue.message}`);
      }
    }
  }

  // --- разделы вики -----------------------------------------------------------
  const sections = parseItems(
    "sections.json",
    arrayOf(loadJson("sections.json", errors), "sections", "sections.json", errors),
    COLLECTION_SCHEMAS.sections,
    errors,
  );
  const sectionIds = new Set(uniqueIds("sections.json", sections, errors).keys());
  const sectionOrders = new Map<number, string>();
  for (const section of sections) {
    const previous = sectionOrders.get(section.order);
    if (previous !== undefined && previous !== section.id) {
      errors.push(
        `src/data/sections.json: order ${section.order} повторяется («${previous}», «${section.id}»)`,
      );
    } else {
      sectionOrders.set(section.order, section.id);
    }
  }

  // --- статьи вики и туториалов ----------------------------------------------
  const wikiArticles: Article[] = [];
  const tutorialArticles: Article[] = [];

  for (const file of listFiles(WIKI_DIR, ".md")) {
    const name = relative(file);
    const parts = name.slice("src/content/wiki/".length).split("/");
    const lang = parts[0];
    if (lang !== "ru" && lang !== "en") {
      errors.push(`${name}: статья должна лежать в папке ru или en`);
      continue;
    }
    if (parts.length < 3) {
      errors.push(`${name}: статья должна лежать в разделе (ru/<раздел>/<статья>.md)`);
      continue;
    }
    const section = parts[1];
    if (section === undefined) continue;
    if (!sectionIds.has(section)) {
      errors.push(`${name}: раздел «${section}» не описан в src/data/sections.json`);
      continue;
    }
    const slug = parts.slice(1).join("/").replace(/\.md$/i, "");
    const raw = readFileSync(file, "utf8");
    let parsed: ReturnType<typeof parseArticleFrontMatter>;
    try {
      parsed = parseArticleFrontMatter(raw);
    } catch (error) {
      errors.push(`${name}: ${error instanceof Error ? error.message : String(error)}`);
      continue;
    }
    const result = wikiSchema.safeParse(parsed.data);
    if (!result.success) {
      for (const issue of result.error.issues) {
        const at = issue.path.length > 0 ? `.${issue.path.map(String).join(".")}` : "";
        errors.push(`${name}: front matter${at}: ${issue.message}`);
      }
      continue;
    }
    const dir = slug.split("/").slice(0, -1).join("/");
    wikiArticles.push({
      file: name,
      lang,
      collection: "wiki",
      section,
      slug,
      dir,
      data: result.data,
      body: parsed.body,
    });
  }

  for (const file of listFiles(TUTORIALS_DIR, ".md")) {
    const name = relative(file);
    const parts = name.slice("src/content/tutorials/".length).split("/");
    const lang = parts[0];
    if (lang !== "ru" && lang !== "en") {
      errors.push(`${name}: туториал должен лежать в папке ru или en`);
      continue;
    }
    if (parts.length !== 2) {
      errors.push(`${name}: туториал должен лежать плоско (ru/<slug>.md)`);
      continue;
    }
    const slug = (parts[1] ?? "").replace(/\.md$/i, "");
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
      errors.push(
        `${name}: slug туториала должен содержать только строчную латиницу, цифры и дефис`,
      );
      continue;
    }
    const raw = readFileSync(file, "utf8");
    let parsed: ReturnType<typeof parseArticleFrontMatter>;
    try {
      parsed = parseArticleFrontMatter(raw);
    } catch (error) {
      errors.push(`${name}: ${error instanceof Error ? error.message : String(error)}`);
      continue;
    }
    const result = wikiSchema.safeParse(parsed.data);
    if (!result.success) {
      for (const issue of result.error.issues) {
        const at = issue.path.length > 0 ? `.${issue.path.map(String).join(".")}` : "";
        errors.push(`${name}: front matter${at}: ${issue.message}`);
      }
      continue;
    }
    tutorialArticles.push({
      file: name,
      lang,
      collection: "tutorials",
      section: "tutorials",
      slug,
      dir: "tutorials",
      data: result.data,
      body: parsed.body,
    });
  }

  // Общий набор логических slug для проверки .md-ссылок между коллекциями:
  // вики — <раздел>/<статья>, туториалы — tutorials/<slug>.
  const slugsByLang = new Map<Lang, Set<string>>(LANGS.map((lang) => [lang, new Set<string>()]));
  const publishedSlugsByLang = new Map<Lang, Set<string>>(
    LANGS.map((lang) => [lang, new Set<string>()]),
  );
  for (const article of [...wikiArticles, ...tutorialArticles]) {
    const key = article.collection === "wiki" ? article.slug : `tutorials/${article.slug}`;
    slugsByLang.get(article.lang)?.add(key);
    if (!article.data.draft) publishedSlugsByLang.get(article.lang)?.add(key);
  }

  const checkParity = (label: string, articles: Article[]) => {
    const bySlug = new Map<string, Map<Lang, Article>>();
    for (const article of articles) {
      let langs = bySlug.get(article.slug);
      if (!langs) {
        langs = new Map<Lang, Article>();
        bySlug.set(article.slug, langs);
      }
      langs.set(article.lang, article);
    }
    for (const [slug, langs] of [...bySlug.entries()].toSorted(([a], [b]) => a.localeCompare(b))) {
      for (const lang of LANGS) {
        if (!langs.has(lang))
          errors.push(`${label}: у статьи «${slug}» нет версии ${lang.toUpperCase()}`);
      }
      const ru = langs.get("ru");
      const en = langs.get("en");
      if (ru && en) {
        if (ru.data.order !== en.data.order) {
          errors.push(
            `${label}: у статьи «${slug}» order не совпадает (ru: ${ru.data.order}, en: ${en.data.order})`,
          );
        }
        if (ru.data.draft !== en.data.draft) {
          errors.push(
            `${label}: у статьи «${slug}» draft не совпадает (ru: ${ru.data.draft}, en: ${en.data.draft})`,
          );
        }
        if ((ru.data.new ?? false) !== (en.data.new ?? false)) {
          errors.push(`${label}: у статьи «${slug}» флаг new не совпадает в RU/EN`);
        }
        if (ru.data.newUntil !== en.data.newUntil) {
          errors.push(`${label}: у статьи «${slug}» newUntil не совпадает в RU/EN`);
        }
      }
    }
  };
  checkParity("вики", wikiArticles);
  checkParity("туториалы", tutorialArticles);

  // order уникален внутри раздела вики / внутри всех туториалов
  const orderKeys = new Map<string, string>();
  for (const article of wikiArticles) {
    const key = `${article.lang}/${article.section}/${article.data.order}`;
    const previous = orderKeys.get(key);
    if (previous !== undefined && previous !== article.slug) {
      errors.push(
        `вики: order ${article.data.order} повторяется в разделе «${article.section}» (${article.lang}): «${previous}», «${article.slug}»`,
      );
    } else {
      orderKeys.set(key, article.slug);
    }
  }
  const tutorialOrderKeys = new Map<string, string>();
  for (const article of tutorialArticles) {
    const key = `${article.lang}/${article.data.order}`;
    const previous = tutorialOrderKeys.get(key);
    if (previous !== undefined && previous !== article.slug) {
      errors.push(
        `туториалы: order ${article.data.order} повторяется (${article.lang}): «${previous}», «${article.slug}»`,
      );
    } else {
      tutorialOrderKeys.set(key, article.slug);
    }
  }

  // ссылки, картинки и сырые ассеты в телах статей и туториалов
  for (const article of [...wikiArticles, ...tutorialArticles]) {
    const body = stripCode(article.body);
    for (const match of body.matchAll(/\]\(([^)\s]+\.md)(?:#[^)]*)?\)/gi)) {
      const raw = match[1];
      if (raw === undefined) continue;
      const target = resolveMarkdownLink(raw, article.lang, article.dir);
      const available = article.data.draft ? slugsByLang : publishedSlugsByLang;
      if (target === null || !available.get(article.lang)?.has(target)) {
        errors.push(`${article.file}: ссылка «${raw}» ведёт в несуществующую статью`);
      }
    }
    for (const match of body.matchAll(/!\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
      const raw = match[1];
      if (raw === undefined) continue;
      if (/^[a-z][a-z0-9+.-]*:/i.test(raw) || raw.startsWith("/")) continue;
      const target = path.resolve(path.dirname(path.join(ROOT, article.file)), raw);
      if (!isPathSafe(target, ROOT)) {
        errors.push(`${article.file}: картинка «${raw}» выходит за пределы проекта`);
      } else if (!existsSync(target)) errors.push(`${article.file}: картинка «${raw}» не найдена`);
    }
    for (const match of article.body.matchAll(/(?:src|href)="(\.\.\/assets\/[^"]+)"/g)) {
      const raw = match[1];
      if (raw === undefined) continue;
      const target = path.resolve(PUBLIC_DIR, raw.replace(/^\.\.\/assets\//, ""));
      if (!isPathSafe(target, PUBLIC_DIR)) {
        errors.push(`${article.file}: ассет «${raw}» выходит за пределы public/`);
      } else if (!existsSync(target)) {
        errors.push(`${article.file}: ассет «${raw}» не найден (ожидается ${relative(target)})`);
      }
    }
  }

  // --- данные базы ------------------------------------------------------------
  const factions = parseItems(
    "factions.json",
    arrayOf(loadJson("factions.json", errors), "factions", "factions.json", errors),
    COLLECTION_SCHEMAS.factions,
    errors,
  );
  const factionIds = new Set(uniqueIds("factions.json", factions, errors).keys());

  const tags = parseItems(
    "tags.json",
    arrayOf(loadJson("tags.json", errors), "tags", "tags.json", errors),
    COLLECTION_SCHEMAS.tags,
    errors,
  );
  const tagIds = new Set(uniqueIds("tags.json", tags, errors).keys());

  const units = parseItems(
    "units.json",
    arrayOf(loadJson("units.json", errors), "units", "units.json", errors),
    COLLECTION_SCHEMAS.units,
    errors,
  );
  const buildings = parseItems(
    "buildings.json",
    arrayOf(loadJson("buildings.json", errors), "buildings", "buildings.json", errors),
    COLLECTION_SCHEMAS.buildings,
    errors,
  );
  const misc = parseItems(
    "misc.json",
    arrayOf(loadJson("misc.json", errors), "misc", "misc.json", errors),
    COLLECTION_SCHEMAS.misc,
    errors,
  );
  const maps = parseItems(
    "maps.json",
    arrayOf(loadJson("maps.json", errors), "maps", "maps.json", errors),
    COLLECTION_SCHEMAS.maps,
    errors,
  );
  const gallery = parseItems(
    "gallery.json",
    arrayOf(loadJson("gallery.json", errors), "gallery", "gallery.json", errors),
    COLLECTION_SCHEMAS.gallery,
    errors,
  );
  const videos = parseItems(
    "videos.json",
    arrayOf(loadJson("videos.json", errors), "videos", "videos.json", errors),
    COLLECTION_SCHEMAS.videos,
    errors,
  );
  const feats = parseItems(
    "feats.json",
    arrayOf(loadJson("feats.json", errors), "feats", "feats.json", errors),
    COLLECTION_SCHEMAS.feats,
    errors,
  );
  const news = parseItems(
    "news.json",
    arrayOf(loadJson("news.json", errors), "news", "news.json", errors),
    COLLECTION_SCHEMAS.news,
    errors,
  );
  const ratings = parseItems(
    "ratings.json",
    arrayOf(loadJson("ratings.json", errors), "ratings", "ratings.json", errors),
    COLLECTION_SCHEMAS.ratings,
    errors,
  );

  uniqueIds("units.json", units, errors);
  uniqueIds("buildings.json", buildings, errors);
  uniqueIds("misc.json", misc, errors);
  uniqueIds("maps.json", maps, errors);
  uniqueIds("gallery.json", gallery, errors);
  uniqueIds("videos.json", videos, errors);
  uniqueIds("feats.json", feats, errors);
  uniqueIds("news.json", news, errors);
  uniqueIds("ratings.json", ratings, errors);
  const unitIds = new Set(units.map((unit) => unit.id));
  const allCardIds = new Set([...units, ...buildings, ...misc].map((card) => card.id));
  const cardIds = new Map<string, string>();
  const tagGroups = new Map(tags.map((tag) => [tag.id, tag.group]));
  const cardTagGroups = new Set<string>(CARD_TAG_GROUPS);
  const weaponTagGroups = new Set<string>(WEAPON_TAG_GROUPS);

  for (const [file, cards] of [
    ["units.json", units],
    ["buildings.json", buildings],
    ["misc.json", misc],
  ] as const) {
    for (const card of cards) {
      const previous = cardIds.get(card.id);
      if (previous !== undefined && previous !== file) {
        errors.push(`src/data/${file}: id «${card.id}» уже используется в ${previous}`);
      } else {
        cardIds.set(card.id, file);
      }
      if (!factionIds.has(card.faction)) {
        errors.push(`src/data/${file}: ${card.id}: неизвестная фракция «${card.faction}»`);
      }
      for (const tag of card.tags) {
        if (!tagIds.has(tag)) {
          errors.push(`src/data/${file}: ${card.id}: незарегистрированный тег «${tag}»`);
        } else if (!cardTagGroups.has(tagGroups.get(tag) ?? "")) {
          errors.push(`src/data/${file}: ${card.id}: тег «${tag}» не обычный тег карточки`);
        }
      }
      if (card.armor !== undefined && card.armor >= 9900 && card.armor <= 10100) {
        errors.push(
          `src/data/${file}: ${card.id}: armor содержит служебное значение ${card.armor}; должно быть нормализовано`,
        );
      }
      for (const [index, weapon] of (card.weapons ?? []).entries()) {
        if (
          weapon.armourIgnoreAmount !== undefined &&
          weapon.armourIgnoreAmount >= 9900 &&
          weapon.armourIgnoreAmount <= 10100
        ) {
          errors.push(
            `src/data/${file}: ${card.id}: оружие ${index + 1}: armourIgnoreAmount содержит служебное значение ${weapon.armourIgnoreAmount}; должно быть нормализовано`,
          );
        }
        const expectedName = expectedWeaponEnglishName(weapon.name.ru);
        if (expectedName && weapon.name.en !== expectedName) {
          errors.push(
            `src/data/${file}: ${card.id}: оружие ${index + 1}: английское название «${weapon.name.en}» не соответствует русскому «${weapon.name.ru}» (ожидается «${expectedName}»)`,
          );
        }
        for (const tag of weapon.tags) {
          if (!tagIds.has(tag)) {
            errors.push(
              `src/data/${file}: ${card.id}: оружие ${index + 1}: незарегистрированный тег «${tag}»`,
            );
          } else if (!weaponTagGroups.has(tagGroups.get(tag) ?? "")) {
            errors.push(
              `src/data/${file}: ${card.id}: оружие ${index + 1}: тег «${tag}» не из групп weapon/sector`,
            );
          }
        }
      }
      for (const tag of card.builder?.healTags ?? []) {
        if (!tagIds.has(tag)) {
          errors.push(`src/data/${file}: ${card.id}: строитель: незарегистрированный тег «${tag}»`);
        } else if (!cardTagGroups.has(tagGroups.get(tag) ?? "")) {
          errors.push(
            `src/data/${file}: ${card.id}: строитель: тег «${tag}» не обычный тег карточки`,
          );
        }
      }
      for (const [index, factory] of (card.factories ?? []).entries()) {
        for (const unitId of factory.producedUnits) {
          if (!unitIds.has(unitId)) {
            errors.push(
              `src/data/${file}: ${card.id}: завод ${index + 1}: неизвестный юнит «${unitId}»`,
            );
          }
        }
      }
      for (const target of card.upgrade?.units ?? []) {
        if (!allCardIds.has(target)) {
          errors.push(`src/data/${file}: ${card.id}: улучшение: неизвестная карточка «${target}»`);
        } else if (target === card.id) {
          errors.push(`src/data/${file}: ${card.id}: улучшение не может вести в саму карточку`);
        }
      }
      for (const [index, transport] of (card.transports ?? []).entries()) {
        for (const tag of transport.cargoTags) {
          if (!tagIds.has(tag)) {
            errors.push(
              `src/data/${file}: ${card.id}: транспорт ${index + 1}: незарегистрированный тег «${tag}»`,
            );
          } else if (!cardTagGroups.has(tagGroups.get(tag) ?? "")) {
            errors.push(
              `src/data/${file}: ${card.id}: транспорт ${index + 1}: тег «${tag}» не обычный тег карточки`,
            );
          }
        }
      }
      if (card.miniIcon) {
        const miniRoot = path.join(PUBLIC_DIR, "img/database/mini");
        const mini = path.resolve(PUBLIC_DIR, card.miniIcon);
        if (!isPathSafe(mini, miniRoot)) {
          errors.push(
            `src/data/${file}: ${card.id}: мини-иконка «${card.miniIcon}» должна лежать в public/img/database/mini`,
          );
        } else if (!existsSync(mini)) {
          errors.push(`src/data/${file}: ${card.id}: нет мини-иконки public/${card.miniIcon}`);
        }
      }
      // Стандартная картинка необязательна: при её отсутствии UI покажет инициалы.
      if (card.image === undefined || card.image === "") continue;
      const image = card.image;
      const target = path.resolve(PUBLIC_DIR, image);
      if (!isPathSafe(target, PUBLIC_DIR)) {
        errors.push(`src/data/${file}: ${card.id}: картинка «${image}» выходит за пределы public/`);
      } else if (!existsSync(target)) {
        errors.push(`src/data/${file}: ${card.id}: нет картинки public/${image}`);
      }
    }
  }

  const ratingIds = new Set(ratings.map((entry) => entry.id));
  for (const feat of feats) {
    for (const unitId of feat.unitIds) {
      if (!unitIds.has(unitId)) {
        errors.push(`src/data/feats.json: ${feat.id}: неизвестный юнит «${unitId}»`);
      }
    }
    if (feat.commanderId && !ratingIds.has(feat.commanderId)) {
      errors.push(`src/data/feats.json: ${feat.id}: неизвестный командир «${feat.commanderId}»`);
    }
  }

  for (const map of maps) {
    if (map.image === undefined) continue;
    const target = path.resolve(PUBLIC_DIR, map.image);
    if (!isPathSafe(target, PUBLIC_DIR)) {
      errors.push(`src/data/maps.json: ${map.id}: картинка «${map.image}» выходит за public/`);
    } else if (!existsSync(target)) {
      errors.push(`src/data/maps.json: ${map.id}: нет картинки public/${map.image}`);
    }
  }
  for (const feat of feats) {
    if (feat.image === undefined) continue;
    const target = path.resolve(PUBLIC_DIR, feat.image);
    if (!isPathSafe(target, PUBLIC_DIR)) {
      errors.push(`src/data/feats.json: ${feat.id}: картинка «${feat.image}» выходит за public/`);
    } else if (!existsSync(target)) {
      errors.push(`src/data/feats.json: ${feat.id}: нет картинки public/${feat.image}`);
    }
  }
  for (const item of gallery) {
    const target = path.resolve(ROOT, "src", item.image);
    if (!isPathSafe(target, path.join(ROOT, "src", "assets/img/gallery"))) {
      errors.push(
        `src/data/gallery.json: ${item.id}: картинка «${item.image}» вне assets/img/gallery`,
      );
    } else if (!existsSync(target)) {
      errors.push(`src/data/gallery.json: ${item.id}: нет файла src/${item.image}`);
    }
  }

  return errors;
}

if (import.meta.main) {
  const errors = validateContent();
  if (errors.length > 0) {
    console.error(`validate-content: найдено ошибок — ${errors.length}`);
    for (const error of errors) console.error(`  ✗ ${error}`);
    process.exit(1);
  }
  console.log("validate-content: OK");
}
