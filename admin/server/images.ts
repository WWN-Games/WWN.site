import { randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { isSlug, slugify } from "../shared/slug.ts";
import type { UploadResult } from "../shared/types.ts";
import { SITE_ROOT } from "./config.ts";
import { readItems } from "./data.ts";
import { atomicWrite, fileExists, HttpError, isInside } from "./http.ts";

const PUBLIC_ROOT = path.join(SITE_ROOT, "public");
const ASSETS_ROOT = path.join(SITE_ROOT, "src/assets");
const MAX_BYTES = 20 * 1024 * 1024;
const ALLOWED_RASTER_MIME = new Set([
  "image/avif",
  "image/gif",
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
]);

export type UploadKind = "article" | "card" | "mini" | "faction" | "map" | "gallery" | "feat";

interface UploadInput {
  kind: UploadKind;
  articleKind?: "wiki" | "tutorials" | undefined;
  filename: string;
  dataUrl: string;
  slug?: string | undefined;
  id?: string | undefined;
  alt?: string | undefined;
}

function decodeDataUrl(dataUrl: string): { mime: string; buffer: Buffer } {
  const match = /^data:([a-z0-9.+-]+\/[a-z0-9.+-]+);base64,([\s\S]+)$/i.exec(dataUrl);
  if (!match) throw new HttpError(400, "Ожидается data URL с base64");
  const mime = (match[1] ?? "").toLowerCase();
  const base64 = match[2] ?? "";
  const buffer = Buffer.from(base64, "base64");
  if (buffer.length === 0) throw new HttpError(400, "Пустой файл");
  if (buffer.length > MAX_BYTES) throw new HttpError(413, "Файл больше 20 МБ");
  return { mime, buffer };
}

async function uniqueArticleName(articleName: string, base: string): Promise<string> {
  const dir = path.join(ASSETS_ROOT, "img/lore");
  let candidate = `${articleName}-${base}`;
  let counter = 2;
  while (await fileExists(path.join(dir, `${candidate}.avif`))) {
    candidate = `${articleName}-${base}-${counter}`;
    counter += 1;
  }
  return candidate;
}

function assertSafeSvg(text: string): void {
  const dangerous = [
    /<script[\s>]/i,
    /<foreignObject[\s>]/i,
    /<iframe[\s>]/i,
    /<object[\s>]/i,
    /<embed[\s>]/i,
    /\son[a-z]+\s*=/i,
    /javascript:/i,
    /<!ENTITY/i,
    /(?:href|xlink:href)\s*=\s*["']\s*(?:https?:)?\/\//i,
  ];
  if (dangerous.some((pattern) => pattern.test(text))) {
    throw new HttpError(400, "SVG содержит недопустимые элементы или ссылки");
  }
}

async function uniqueGalleryId(base: string): Promise<string> {
  const gallery = await readItems<{ id: string }>("gallery");
  const taken = new Set(gallery.map((entry) => entry.id));
  const stem = (base || "screenshot").replace(/-+$/, "") || "screenshot";
  let candidate = stem;
  let counter = 2;
  while (
    taken.has(candidate) ||
    (await fileExists(path.join(ASSETS_ROOT, "img/gallery", `${candidate}.avif`)))
  ) {
    candidate = `${stem}-${counter}`;
    counter += 1;
  }
  return candidate;
}

async function saveRaster(
  buffer: Buffer,
  target: string,
  width: number,
): Promise<{ width: number; height: number; size: number }> {
  const tmp = `${target}.${process.pid}.${randomUUID()}.tmp`;
  await fs.mkdir(path.dirname(target), { recursive: true });
  try {
    await sharp(buffer, { failOn: "none", limitInputPixels: 50_000_000 })
      .rotate()
      .resize({ width, withoutEnlargement: true })
      /* effort 4 у AVIF — десятки секунд на больших скриншотах; effort 1
         кодирует в разы быстрее при близком размере файла. */
      .avif({ quality: 80, effort: 1 })
      .toFile(tmp);
    await fs.rename(tmp, target);
    const [meta, stat] = await Promise.all([sharp(target).metadata(), fs.stat(target)]);
    return {
      width: meta.width ?? 0,
      height: meta.height ?? 0,
      size: stat.size,
    };
  } catch (error) {
    await fs.rm(tmp, { force: true });
    throw new HttpError(400, "Не удалось обработать изображение", [
      error instanceof Error ? error.message : String(error),
    ]);
  }
}

export async function saveUpload(input: UploadInput): Promise<UploadResult> {
  if (!input || typeof input !== "object") throw new HttpError(400, "Нет данных файла");
  const { mime, buffer } = decodeDataUrl(input.dataUrl);
  if (input.kind !== "faction" && !ALLOWED_RASTER_MIME.has(mime)) {
    throw new HttpError(400, `Недопустимый формат изображения: ${mime}`);
  }
  const original = path.basename(input.filename || "image");
  const base = slugify(original.replace(/\.[^.]+$/, "")) || "image";

  if (input.kind === "article") {
    const parts = (input.slug ?? "").split("/");
    const articleName = parts[parts.length - 1] ?? "";
    if (!isSlug(articleName)) throw new HttpError(400, "Сначала задайте корректный slug статьи");
    const name = await uniqueArticleName(articleName, base);
    const target = path.join(ASSETS_ROOT, "img/lore", `${name}.avif`);
    if (!isInside(path.join(ASSETS_ROOT, "img/lore"), target)) {
      throw new HttpError(400, "Некорректный путь изображения");
    }
    const meta = await saveRaster(buffer, target, 1920);
    const relative = `assets/img/lore/${name}.avif`;
    const alt = (input.alt ?? "").replace(/[\r\n]+/g, " ").trim() || "Иллюстрация";
    const prefix = input.articleKind === "tutorials" ? "../../../" : "../../../../";
    return {
      path: relative,
      url: `/media/assets/img/lore/${name}.avif`,
      markdown: `![${alt}](${prefix}${relative})`,
      ...meta,
    };
  }

  if (input.kind === "card") {
    const id = (input.id ?? "").trim();
    if (!isSlug(id)) throw new HttpError(400, "Сначала задайте корректный id карточки");
    const target = path.join(PUBLIC_ROOT, "img/database", `${id}.avif`);
    if (!isInside(path.join(PUBLIC_ROOT, "img/database"), target)) {
      throw new HttpError(400, "Некорректный путь изображения");
    }
    const meta = await saveRaster(buffer, target, 256);
    return {
      path: `img/database/${id}.avif`,
      url: `/media/public/img/database/${id}.avif`,
      ...meta,
    };
  }

  if (input.kind === "mini") {
    const id = (input.id ?? "").trim();
    if (!isSlug(id)) throw new HttpError(400, "Сначала задайте корректный id карточки");
    const target = path.join(PUBLIC_ROOT, "img/database/mini", `${id}.avif`);
    if (!isInside(path.join(PUBLIC_ROOT, "img/database/mini"), target)) {
      throw new HttpError(400, "Некорректный путь изображения");
    }
    const meta = await saveRaster(buffer, target, 128);
    return {
      path: `img/database/mini/${id}.avif`,
      url: `/media/public/img/database/mini/${id}.avif`,
      ...meta,
    };
  }

  if (input.kind === "map") {
    const id = (input.id ?? "").trim();
    if (!isSlug(id)) throw new HttpError(400, "Сначала задайте корректный id карты");
    const target = path.join(PUBLIC_ROOT, "img/maps", `${id}.avif`);
    if (!isInside(path.join(PUBLIC_ROOT, "img/maps"), target)) {
      throw new HttpError(400, "Некорректный путь изображения");
    }
    const meta = await saveRaster(buffer, target, 1600);
    return {
      path: `img/maps/${id}.avif`,
      url: `/media/public/img/maps/${id}.avif`,
      ...meta,
    };
  }

  if (input.kind === "feat") {
    const id = (input.id ?? "").trim();
    if (!isSlug(id)) throw new HttpError(400, "Сначала задайте корректный id подвига");
    const target = path.join(PUBLIC_ROOT, "img/feats", `${id}.avif`);
    if (!isInside(path.join(PUBLIC_ROOT, "img/feats"), target)) {
      throw new HttpError(400, "Некорректный путь изображения");
    }
    const meta = await saveRaster(buffer, target, 960);
    return {
      path: `img/feats/${id}.avif`,
      url: `/media/public/img/feats/${id}.avif`,
      ...meta,
    };
  }

  if (input.kind === "gallery") {
    const requestedId = (input.id ?? "").trim();
    if (requestedId && !isSlug(requestedId)) {
      throw new HttpError(400, "id скриншота: только латиница, цифры и дефис");
    }
    const id = requestedId || (await uniqueGalleryId(base));
    const target = path.join(ASSETS_ROOT, "img/gallery", `${id}.avif`);
    if (!isInside(path.join(ASSETS_ROOT, "img/gallery"), target)) {
      throw new HttpError(400, "Некорректный путь изображения");
    }
    const meta = await saveRaster(buffer, target, 1920);
    return {
      path: `assets/img/gallery/${id}.avif`,
      url: `/media/assets/img/gallery/${id}.avif`,
      id,
      ...meta,
    };
  }

  if (input.kind === "faction") {
    const id = (input.id ?? "").trim();
    if (!isSlug(id)) throw new HttpError(400, "Сначала задайте корректный id фракции");
    if (mime !== "image/svg+xml" && !original.toLowerCase().endsWith(".svg")) {
      throw new HttpError(400, "Эмблема фракции должна быть SVG");
    }
    if (buffer.length > 2 * 1024 * 1024) throw new HttpError(413, "SVG больше 2 МБ");
    const text = buffer.toString("utf8");
    if (!/<svg[\s>]/i.test(text)) throw new HttpError(400, "В файле нет SVG-разметки");
    assertSafeSvg(text);
    const target = path.join(ASSETS_ROOT, "img/factions", `${id}.svg`);
    if (!isInside(path.join(ASSETS_ROOT, "img/factions"), target)) {
      throw new HttpError(400, "Некорректный путь эмблемы");
    }
    await atomicWrite(target, `${text.trimEnd()}\n`);
    return {
      path: `assets/img/factions/${id}.svg`,
      url: `/media/assets/img/factions/${id}.svg`,
      size: buffer.length,
    };
  }

  throw new HttpError(400, "Неизвестный тип загрузки");
}
