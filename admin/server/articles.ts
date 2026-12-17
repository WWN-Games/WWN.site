import { promises as fs } from "node:fs";
import path from "node:path";

import { parseArticleFrontMatter, serializeArticleFrontMatter } from "../../src/lib/frontmatter.ts";
import { type WikiFrontMatter, wikiSchema } from "../../src/lib/schemas.ts";
import { isRealDate, todayIso } from "../shared/date.ts";
import { nextOrder } from "../shared/order.ts";
import { isSlug } from "../shared/slug.ts";
import type {
  Article,
  ArticleFile,
  ArticleKind,
  ArticleSaveInput,
  ArticleSummary,
  Lang,
} from "../shared/types.ts";
import { SITE_ROOT } from "./config.ts";
import { readSections } from "./data.ts";
import { atomicWrite, fileExists, HttpError, isInside, readText, toPosix } from "./http.ts";
import { runValidation } from "./validation.ts";

const CONTENT_ROOTS: Record<ArticleKind, string> = {
  wiki: path.join(SITE_ROOT, "src/content/wiki"),
  tutorials: path.join(SITE_ROOT, "src/content/tutorials"),
};
const LANGS: Lang[] = ["ru", "en"];

interface ParsedFile extends WikiFrontMatter {
  extra: Record<string, unknown>;
  body: string;
  file: string;
  exists: boolean;
}

export function parseArticleKind(value: unknown): ArticleKind {
  return value === "tutorials" ? "tutorials" : "wiki";
}

function articlePath(kind: ArticleKind, lang: Lang, slug: string): string {
  const root = path.resolve(CONTENT_ROOTS[kind], lang);
  const target = path.resolve(root, `${slug}.md`);
  if (!isInside(root, target)) throw new HttpError(400, "Некорректный путь статьи");
  return target;
}

function validateSlug(kind: ArticleKind, slug: string): void {
  const parts = slug.split("/");
  if (kind === "tutorials") {
    if (parts.length !== 1 || !isSlug(parts[0] ?? "")) {
      throw new HttpError(
        400,
        "Slug туториала должен содержать только строчную латиницу, цифры и дефис",
      );
    }
    return;
  }
  if (parts.length !== 2 || !parts[0] || !isSlug(parts[1] ?? "")) {
    throw new HttpError(400, "Некорректный slug статьи");
  }
}

function serializeArticle(file: ParsedFile): string {
  const data: WikiFrontMatter = {
    title: file.title,
    desc: file.desc,
    order: file.order,
    updated: file.updated,
    draft: file.draft,
    new: file.new ?? false,
    ...(file.newUntil ? { newUntil: file.newUntil } : {}),
  };
  return serializeArticleFrontMatter(data, file.body.trimEnd(), file.extra);
}

async function readOne(kind: ArticleKind, lang: Lang, slug: string): Promise<ParsedFile | null> {
  const file = articlePath(kind, lang, slug);
  if (!(await fileExists(file))) return null;
  const relative = toPosix(path.relative(SITE_ROOT, file));
  const raw = await readText(file);
  let parsed: ReturnType<typeof parseArticleFrontMatter>;
  try {
    parsed = parseArticleFrontMatter(raw);
  } catch (error) {
    throw new HttpError(500, `Ошибка front matter: ${relative}`, [
      error instanceof Error ? error.message : String(error),
    ]);
  }
  const result = wikiSchema.safeParse(parsed.data);
  if (!result.success) {
    throw new HttpError(
      500,
      `Некорректный front matter: ${relative}`,
      result.error.issues.map((issue) => {
        const at = issue.path.map(String).join(".");
        return `${at ? `${at}: ` : ""}${issue.message}`;
      }),
    );
  }
  const extra = Object.fromEntries(parsed.unknownKeys.map((key) => [key, parsed.data[key]]));
  return {
    ...result.data,
    extra,
    body: parsed.body.replace(/^\r?\n+/, ""),
    file: relative,
    exists: true,
  };
}

async function walk(dir: string, prefix = ""): Promise<string[]> {
  const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => null);
  if (!entries) return [];
  const result: string[] = [];
  for (const entry of entries) {
    if (entry.name.startsWith(".")) continue;
    const full = path.join(dir, entry.name);
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      result.push(...(await walk(full, rel)));
    } else if (entry.isFile() && entry.name.endsWith(".md")) {
      result.push(rel.slice(0, -3));
    }
  }
  return result.toSorted((a, b) => a.localeCompare(b));
}

export async function listArticles(kind: ArticleKind = "wiki"): Promise<ArticleSummary[]> {
  const sections = await readSections();
  const sectionOrder = new Map(sections.map((section) => [section.id, section.order]));
  const slugs = new Set<string>();
  for (const lang of LANGS) {
    for (const slug of await walk(path.join(CONTENT_ROOTS[kind], lang))) slugs.add(slug);
  }

  const summaries: ArticleSummary[] = [];
  for (const slug of slugs) {
    const section = kind === "wiki" ? (slug.split("/")[0] ?? "") : "";
    let ru: ParsedFile | null = null;
    let en: ParsedFile | null = null;
    let error: string | undefined;
    try {
      [ru, en] = await Promise.all([readOne(kind, "ru", slug), readOne(kind, "en", slug)]);
    } catch (cause) {
      error = cause instanceof Error ? cause.message : String(cause);
    }
    const base = ru ?? en;
    let mtime = 0;
    for (const file of [ru, en]) {
      if (!file) continue;
      try {
        const stat = await fs.stat(path.join(SITE_ROOT, file.file));
        mtime = Math.max(mtime, stat.mtimeMs);
      } catch {
        // файл исчез между чтениями — не критично для списка
      }
    }
    summaries.push({
      kind,
      slug,
      section,
      title: { ru: ru?.title ?? "", en: en?.title ?? "" },
      desc: { ru: ru?.desc ?? "", en: en?.desc ?? "" },
      order: base?.order ?? 0,
      updated: base?.updated ?? "",
      draft: base?.draft ?? false,
      new: base?.new ?? false,
      newUntil: base?.newUntil,
      hasRu: ru !== null,
      hasEn: en !== null,
      orderMismatch: ru !== null && en !== null && ru.order !== en.order,
      draftMismatch: ru !== null && en !== null && ru.draft !== en.draft,
      mtime,
      error,
    });
  }

  return summaries.toSorted((a, b) => {
    if (kind === "wiki") {
      const sectionA = sectionOrder.get(a.section) ?? 999;
      const sectionB = sectionOrder.get(b.section) ?? 999;
      const diff =
        sectionA - sectionB ||
        a.section.localeCompare(b.section) ||
        a.order - b.order ||
        a.title.ru.localeCompare(b.title.ru, "ru");
      if (diff !== 0) return diff;
    }
    return a.order - b.order || a.title.ru.localeCompare(b.title.ru, "ru");
  });
}

export async function readArticle(kind: ArticleKind, slug: string): Promise<Article> {
  validateSlug(kind, slug);
  const section = kind === "wiki" ? (slug.split("/")[0] ?? "") : "";
  const [ru, en] = await Promise.all([readOne(kind, "ru", slug), readOne(kind, "en", slug)]);
  if (!ru && !en) throw new HttpError(404, `Статья «${slug}» не найдена`);

  const base = ru ?? en;
  const empty = (lang: Lang): ArticleFile => ({
    title: "",
    desc: "",
    body: "",
    file: toPosix(path.relative(SITE_ROOT, articlePath(kind, lang, slug))),
    exists: false,
  });
  const toFile = (file: ParsedFile | null, lang: Lang): ArticleFile =>
    file
      ? {
          title: file.title,
          desc: file.desc,
          body: file.body,
          file: file.file,
          exists: true,
          extra: file.extra,
        }
      : empty(lang);

  return {
    kind,
    slug,
    section,
    order: base?.order ?? 1,
    updated: base?.updated ?? todayIso(),
    draft: base?.draft ?? true,
    new: base?.new ?? false,
    newUntil: base?.newUntil,
    orderMismatch: ru !== null && en !== null && ru.order !== en.order,
    draftMismatch: ru !== null && en !== null && ru.draft !== en.draft,
    ru: toFile(ru, "ru"),
    en: toFile(en, "en"),
  };
}

export async function saveArticle(input: ArticleSaveInput): Promise<{
  article: Article;
  validation: ReturnType<typeof runValidation>;
}> {
  if (input === null || typeof input !== "object") throw new HttpError(400, "Нет данных статьи");
  const kind = parseArticleKind(input.kind);
  const sections = await readSections();

  if (kind === "wiki") {
    if (!sections.some((section) => section.id === input.section)) {
      throw new HttpError(400, `Неизвестный раздел «${input.section}»`);
    }
    const parts = input.slug.split("/");
    if (parts.length !== 2 || parts[0] !== input.section || !isSlug(parts[1] ?? "")) {
      throw new HttpError(400, "Slug должен быть в формате «раздел/статья» и содержать латиницу");
    }
  } else {
    validateSlug(kind, input.slug);
  }

  if (input.originalSlug) validateSlug(kind, input.originalSlug);
  if (!isRealDate(input.updated)) throw new HttpError(400, "Дата должна быть в формате YYYY-MM-DD");
  if (typeof input.draft !== "boolean") throw new HttpError(400, "draft должен быть boolean");
  if (typeof input.new !== "boolean") throw new HttpError(400, "new должен быть boolean");
  if (input.newUntil && !isRealDate(input.newUntil)) {
    throw new HttpError(400, "newUntil должна быть датой YYYY-MM-DD");
  }

  for (const lang of LANGS) {
    const file = input[lang];
    if (!file || typeof file.title !== "string" || file.title.trim() === "") {
      throw new HttpError(400, `Заголовок ${lang.toUpperCase()} не заполнен`);
    }
    if (typeof file.desc !== "string" || file.desc.trim() === "") {
      throw new HttpError(400, `Описание ${lang.toUpperCase()} не заполнено`);
    }
    if (typeof file.body !== "string") {
      throw new HttpError(400, `Текст ${lang.toUpperCase()} должен быть строкой`);
    }
  }

  const all = await listArticles(kind);
  const original = input.originalSlug
    ? all.find((article) => article.slug === input.originalSlug)
    : undefined;
  const sameSection = kind !== "wiki" || original?.section === input.section;
  const order =
    original && sameSection
      ? original.order
      : nextOrder(
          kind === "wiki" ? all.filter((article) => article.section === input.section) : all,
        );

  const oldPaths = input.originalSlug
    ? LANGS.map((lang) => articlePath(kind, lang, input.originalSlug as string))
    : [];
  const newPaths = LANGS.map((lang) => articlePath(kind, lang, input.slug));
  const renaming = Boolean(input.originalSlug && input.originalSlug !== input.slug);
  if (renaming) {
    for (const target of newPaths) {
      if (await fileExists(target)) {
        throw new HttpError(
          409,
          `Файл уже существует: ${toPosix(path.relative(SITE_ROOT, target))}`,
        );
      }
    }
  } else if (!input.originalSlug) {
    for (const target of newPaths) {
      if (await fileExists(target)) {
        throw new HttpError(
          409,
          `Статья уже существует: ${toPosix(path.relative(SITE_ROOT, target))}`,
        );
      }
    }
  }

  const oldFiles = input.originalSlug
    ? await Promise.all(LANGS.map((lang) => readOne(kind, lang, input.originalSlug as string)))
    : [null, null];
  const previousUpdated = oldFiles.find((file): file is ParsedFile => file !== null)?.updated;
  const contentChanged = LANGS.some((lang, index) => {
    const old = oldFiles[index];
    if (!old) return true;
    const next = input[lang];
    return (
      old.title !== next.title.trim() ||
      old.desc !== next.desc.trim() ||
      old.body.trimEnd() !== next.body.trimEnd() ||
      old.order !== order ||
      old.draft !== input.draft ||
      (old.new ?? false) !== input.new ||
      old.newUntil !== input.newUntil
    );
  });
  const updated =
    previousUpdated && contentChanged && input.updated === previousUpdated
      ? todayIso()
      : input.updated;

  for (const [index, lang] of LANGS.entries()) {
    const old = oldFiles[index];
    const payload: ParsedFile = {
      title: input[lang].title.trim(),
      desc: input[lang].desc.trim(),
      order,
      updated,
      draft: input.draft,
      new: input.new,
      ...(input.newUntil ? { newUntil: input.newUntil } : {}),
      extra: old?.extra ?? {},
      body: input[lang].body,
      file: toPosix(path.relative(SITE_ROOT, newPaths[index] as string)),
      exists: true,
    };
    await atomicWrite(newPaths[index] as string, serializeArticle(payload));
  }

  if (renaming) {
    for (const old of oldPaths) {
      await fs.rm(old, { force: true });
    }
  }

  return {
    article: await readArticle(kind, input.slug),
    validation: runValidation(),
  };
}

export async function reorderArticles(
  kind: ArticleKind,
  section: string,
  slugs: string[],
): Promise<{
  articles: ArticleSummary[];
  validation: ReturnType<typeof runValidation>;
}> {
  if (kind === "wiki") {
    const sections = await readSections();
    if (!sections.some((entry) => entry.id === section)) {
      throw new HttpError(400, `Неизвестный раздел «${section}»`);
    }
  }
  const all = await listArticles(kind);
  const inSection = kind === "wiki" ? all.filter((article) => article.section === section) : all;
  if (inSection.some((article) => article.error)) {
    throw new HttpError(409, "В разделе есть статьи с ошибками — сначала исправьте их");
  }
  const expected = new Set(inSection.map((article) => article.slug));
  if (
    slugs.length !== inSection.length ||
    new Set(slugs).size !== slugs.length ||
    slugs.some((slug) => !expected.has(slug))
  ) {
    throw new HttpError(400, "Список статей не совпадает с разделом");
  }

  for (const [index, slug] of slugs.entries()) {
    const order = index + 1;
    const current = inSection.find((article) => article.slug === slug);
    if (!current || current.order === order) continue;
    const files = await Promise.all(LANGS.map((lang) => readOne(kind, lang, slug)));
    for (const file of files) {
      if (!file || file.order === order) continue;
      await atomicWrite(path.join(SITE_ROOT, file.file), serializeArticle({ ...file, order }));
    }
  }

  return {
    articles: await listArticles(kind),
    validation: runValidation(),
  };
}

export async function deleteArticle(
  kind: ArticleKind,
  slug: string,
): Promise<ReturnType<typeof runValidation>> {
  validateSlug(kind, slug);
  const paths = LANGS.map((lang) => articlePath(kind, lang, slug));
  const existed = await Promise.all(paths.map((file) => fileExists(file)));
  if (!existed.some(Boolean)) throw new HttpError(404, `Статья «${slug}» не найдена`);
  for (const file of paths) await fs.rm(file, { force: true });
  return runValidation();
}

export async function duplicateArticle(
  kind: ArticleKind,
  slug: string,
): Promise<{
  article: Article;
  validation: ReturnType<typeof runValidation>;
}> {
  const source = await readArticle(kind, slug);
  const section = source.section;
  let candidate = `${slug}-copy`;
  let counter = 2;
  while (
    (await fileExists(articlePath(kind, "ru", candidate))) ||
    (await fileExists(articlePath(kind, "en", candidate)))
  ) {
    candidate = `${slug}-copy-${counter}`;
    counter += 1;
  }
  return saveArticle({
    kind,
    section,
    slug: candidate,
    updated: todayIso(),
    draft: true,
    new: false,
    ru: {
      title: `${source.ru.title || source.en.title} (копия)`.trim(),
      desc: source.ru.desc || source.en.desc,
      body: source.ru.body,
    },
    en: {
      title: `${source.en.title || source.ru.title} (copy)`.trim(),
      desc: source.en.desc || source.ru.desc,
      body: source.en.body,
    },
  });
}
