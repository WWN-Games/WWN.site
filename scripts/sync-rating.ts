/* ============================================================================
   WWN — синхронизация рейтинга игроков из Google Sheets.
   Запуск: node scripts/sync-rating.ts
   Данные для страницы /rating/: src/data/ratings.json.
   Скрипт только читает таблицу и атомарно обновляет файл; коммит и запуск
   сборки выполняет .github/workflows/sync-rating.yml.
   ============================================================================ */

import { readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import { ratingSchema } from "../src/lib/schemas.ts";

const SHEET_ID = process.env.WWN_RATING_SHEET_ID ?? "1n3f2d6EtylTdEOuaCLwCy7khkk-vJodC";
const GID = process.env.WWN_RATING_GID ?? "303803870";
const SOURCE = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:json&gid=${GID}`;
const TARGET = path.resolve(import.meta.dirname, "..", "src/data/ratings.json");
const FEATS = path.resolve(import.meta.dirname, "..", "src/data/feats.json");
const REQUEST_TIMEOUT_MS = 30_000;
const MIN_RETAINED_RATIO = 0.5;

interface GvizCell {
  v?: unknown;
  f?: string | null;
}

interface GvizRow {
  c?: Array<GvizCell | null>;
}

export interface GvizPayload {
  table: {
    cols: Array<{ label?: string | null }>;
    rows: GvizRow[];
  };
}

const COLUMN_ALIASES: Record<string, string[]> = {
  nickname: ["ник", "nickname", "nick"],
  rating: ["рейтинг", "rating"],
  wins: ["победы", "wins"],
  losses: ["поражения", "losses"],
  games: ["игр", "games"],
  winRate: ["win-rate", "winrate"],
  lossesTotalCost: ["потери всего ($)", "потери всего", "total losses"],
  lossesTotalUnits: ["потери юнитов всего", "losses total units"],
  place: ["место", "rank", "place"],
};

const REQUIRED_COLUMNS: ReadonlyArray<[key: string, title: string]> = [
  ["nickname", "Ник"],
  ["rating", "Рейтинг"],
];

const FALLBACK_INDEXES: Record<string, number> = {
  nickname: 0,
  rating: 1,
  wins: 2,
  losses: 3,
  games: 4,
  winRate: 5,
  lossesTotalCost: 6,
  lossesTotalUnits: 7,
  place: 8,
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function normalizeHeader(value: string | null | undefined): string {
  return (value ?? "").trim().toLowerCase().replace(/\s+/g, " ");
}

function columnIndexes(cols: Array<{ label?: string | null }>): Record<string, number> {
  const headers = cols.map((col) => normalizeHeader(col.label));
  const hasHeaders = headers.some(Boolean);
  const result: Record<string, number> = {};
  for (const [key, aliases] of Object.entries(COLUMN_ALIASES)) {
    const index = hasHeaders
      ? headers.findIndex((header) => {
          if (!header) return false;
          if (key === "nickname" && (header.endsWith("ник") || header.endsWith("nickname"))) {
            return true;
          }
          return aliases.some((alias) => header === alias);
        })
      : -1;
    result[key] = index >= 0 ? index : hasHeaders ? -1 : (FALLBACK_INDEXES[key] ?? -1);
  }
  return result;
}

function cellValue(row: GvizRow, index: number): unknown {
  if (index < 0) return undefined;
  return row.c?.[index]?.v;
}

function textValue(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function numberValue(value: unknown): number | undefined {
  if (typeof value === "number") return Number.isFinite(value) ? value : undefined;
  if (typeof value !== "string") return undefined;
  let text = value
    .trim()
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, "")
    .replace(/[$€₽%]/g, "");
  if (!text) return undefined;
  text = text.replace(/,/g, ".");
  const parts = text.split(".");
  if (parts.length > 2) {
    text = `${parts.slice(0, -1).join("")}.${parts.at(-1)}`;
  }
  const parsed = Number(text);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function integerValue(value: unknown): number | undefined {
  const parsed = numberValue(value);
  return parsed === undefined ? undefined : Math.round(parsed);
}

function percentValue(cell: GvizCell | null | undefined): number | undefined {
  const value = cell?.v;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return undefined;
    return (cell?.f ?? "").includes("%") ? value * 100 : value;
  }
  const text = textValue(value);
  if (!text) return undefined;
  const parsed = numberValue(text);
  if (parsed === undefined) return undefined;
  if (text.includes("%")) return parsed;
  return parsed >= 0 && parsed <= 1 ? parsed * 100 : parsed;
}

function makeId(nickname: string, used: Set<string>): string {
  const base =
    nickname
      .toLocaleLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, "-")
      .replace(/^-+|-+$/g, "") || "player";
  let id = base;
  let suffix = 2;
  while (used.has(id)) {
    id = `${base}-${suffix}`;
    suffix += 1;
  }
  used.add(id);
  return id;
}

const SCHEMA = [
  "Динамический рейтинг из Google Sheets. id — стабильный идентификатор; nickname — ник; rating — рейтинг; wins/losses/games — победы/поражения/игры; winRate — win-rate в процентах; lossesTotalCost/lossesTotalUnits — суммарные потери; place — место из таблицы.",
  "Файл обновляется scripts/sync-rating.ts и workflow .github/workflows/sync-rating.yml (cron + коммит в main); вручную не редактировать.",
];

export function parseGvizPayload(raw: string): GvizPayload {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("Не удалось разобрать ответ Google Sheets");
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw.slice(start, end + 1));
  } catch (error) {
    throw new Error("Не удалось разобрать ответ Google Sheets", { cause: error });
  }
  if (
    !isRecord(parsed) ||
    !isRecord(parsed.table) ||
    !Array.isArray(parsed.table.cols) ||
    !Array.isArray(parsed.table.rows)
  ) {
    throw new Error("Google Sheets вернул неожиданный формат таблицы");
  }
  return parsed as unknown as GvizPayload;
}

export function buildRatings(
  payload: GvizPayload,
  existingRatings: ReadonlyArray<Record<string, unknown>> = [],
): Array<Record<string, unknown>> {
  const indexes = columnIndexes(payload.table.cols);
  const missingColumns = REQUIRED_COLUMNS.filter(([key]) => (indexes[key] ?? -1) < 0).map(
    ([, title]) => title,
  );
  if (missingColumns.length > 0) {
    throw new Error(`В таблице не найдены обязательные колонки: ${missingColumns.join(", ")}`);
  }

  const reservedIds = new Set<string>();
  const assignedIds = new Set<string>();
  const existingByNickname = new Map<string, string[]>();
  for (const item of existingRatings) {
    if (typeof item.id !== "string" || typeof item.nickname !== "string") continue;
    const id = item.id.trim();
    const key = item.nickname.trim().toLowerCase();
    if (!id || !key) continue;
    reservedIds.add(id);
    const ids = existingByNickname.get(key) ?? [];
    ids.push(id);
    existingByNickname.set(key, ids);
  }
  const usedIds = new Set(reservedIds);
  const ratings: Array<Record<string, unknown>> = [];

  for (const row of payload.table.rows) {
    const nickname = textValue(cellValue(row, indexes.nickname ?? -1));
    if (!nickname || nickname.toLowerCase() === "ник") continue;

    const queue = existingByNickname.get(nickname.toLowerCase());
    let id: string | undefined;
    while (queue?.length) {
      const candidate = queue.shift();
      if (candidate && !assignedIds.has(candidate)) {
        id = candidate;
        break;
      }
    }
    if (id) {
      assignedIds.add(id);
    } else {
      id = makeId(nickname, usedIds);
      assignedIds.add(id);
    }

    const entry: Record<string, unknown> = {
      id,
      nickname,
      rating: numberValue(cellValue(row, indexes.rating ?? -1)) ?? 0,
    };
    const wins = integerValue(cellValue(row, indexes.wins ?? -1));
    const losses = integerValue(cellValue(row, indexes.losses ?? -1));
    const games = integerValue(cellValue(row, indexes.games ?? -1));
    const winRate = percentValue(row.c?.[indexes.winRate ?? -1] ?? null);
    const lossesTotalCost = numberValue(cellValue(row, indexes.lossesTotalCost ?? -1));
    const lossesTotalUnits = numberValue(cellValue(row, indexes.lossesTotalUnits ?? -1));
    const place = integerValue(cellValue(row, indexes.place ?? -1));

    if (wins !== undefined) entry.wins = wins;
    if (losses !== undefined) entry.losses = losses;
    if (games !== undefined) entry.games = games;
    if (winRate !== undefined) entry.winRate = Math.round(winRate * 100) / 100;
    if (lossesTotalCost !== undefined) entry.lossesTotalCost = lossesTotalCost;
    if (lossesTotalUnits !== undefined) entry.lossesTotalUnits = lossesTotalUnits;
    if (place !== undefined) entry.place = place;
    ratings.push(entry);
  }

  return ratings;
}

export interface RatingValidationOptions {
  existingRatings?: ReadonlyArray<Record<string, unknown>>;
  protectedIds?: Iterable<string>;
  minRetainedRatio?: number;
}

export function validateRatings(
  ratings: ReadonlyArray<Record<string, unknown>>,
  options: RatingValidationOptions = {},
): void {
  if (ratings.length === 0) {
    throw new Error("Google Sheets не вернул ни одного игрока");
  }

  const ids = new Set<string>();
  for (const [index, entry] of ratings.entries()) {
    const parsed = ratingSchema.safeParse(entry);
    if (!parsed.success) {
      const details = parsed.error.issues
        .slice(0, 3)
        .map((issue) => `${issue.path.map(String).join(".") || "запись"}: ${issue.message}`)
        .join("; ");
      const label =
        typeof entry.nickname === "string" && entry.nickname ? entry.nickname : `№${index + 1}`;
      throw new Error(`Некорректная запись рейтинга (${label}): ${details}`);
    }
    if (ids.has(parsed.data.id)) {
      throw new Error(`В рейтинге повторяется id «${parsed.data.id}»`);
    }
    ids.add(parsed.data.id);
  }

  if (options.protectedIds) {
    const missing = [...options.protectedIds].filter((id) => !ids.has(id));
    if (missing.length > 0) {
      throw new Error(`В рейтинге отсутствуют командиры из feats.json: ${missing.join(", ")}`);
    }
  }

  const existingCount = options.existingRatings?.length ?? 0;
  const minRetainedRatio = options.minRetainedRatio ?? MIN_RETAINED_RATIO;
  if (existingCount > 0 && ratings.length / existingCount < minRetainedRatio) {
    throw new Error(
      `Количество игроков резко уменьшилось: было ${existingCount}, стало ${ratings.length}; обновление отменено`,
    );
  }
}

async function fetchSheet(): Promise<GvizPayload> {
  let response: Response;
  try {
    response = await fetch(SOURCE, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`Не удалось запросить Google Sheets: ${reason}`, { cause: error });
  }
  if (!response.ok) throw new Error(`Google Sheets вернул HTTP ${response.status}`);
  return parseGvizPayload(await response.text());
}

async function readExistingRatings(
  target: string,
): Promise<{ previous: string; ratings: Record<string, unknown>[] }> {
  let previous: string;
  try {
    previous = await readFile(target, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return { previous: "", ratings: [] };
    }
    throw error;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(previous);
  } catch (error) {
    throw new Error(`Файл ${path.basename(target)} повреждён: не удалось разобрать JSON`, {
      cause: error,
    });
  }
  if (!isRecord(parsed) || !Array.isArray(parsed.ratings)) {
    throw new Error(`Файл ${path.basename(target)} повреждён: нет массива ratings`);
  }
  const ratings: Record<string, unknown>[] = [];
  for (const entry of parsed.ratings) {
    if (!isRecord(entry)) {
      throw new Error(`Файл ${path.basename(target)} повреждён: некорректная запись рейтинга`);
    }
    ratings.push(entry);
  }
  return { previous, ratings };
}

async function readCommanderIds(): Promise<Set<string>> {
  let raw: string;
  try {
    raw = await readFile(FEATS, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return new Set();
    throw error;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    throw new Error("Не удалось разобрать src/data/feats.json", { cause: error });
  }
  if (!isRecord(parsed) || !Array.isArray(parsed.feats)) return new Set();
  const ids = new Set<string>();
  for (const feat of parsed.feats) {
    if (isRecord(feat) && typeof feat.commanderId === "string" && feat.commanderId) {
      ids.add(feat.commanderId);
    }
  }
  return ids;
}

async function main(): Promise<void> {
  const payload = await fetchSheet();
  const { previous, ratings: existingRatings } = await readExistingRatings(TARGET);
  const protectedIds = await readCommanderIds();

  const ratings = buildRatings(payload, existingRatings);
  validateRatings(ratings, { existingRatings, protectedIds });

  const next = `${JSON.stringify({ _schema: SCHEMA, ratings }, null, 2)}\n`;
  if (previous === next) {
    console.log(`rating: без изменений, игроков ${ratings.length}`);
    return;
  }

  const tmp = `${TARGET}.${process.pid}.tmp`;
  await writeFile(tmp, next, "utf8");
  try {
    await rename(tmp, TARGET);
  } catch (error) {
    await rm(tmp, { force: true });
    throw error;
  }
  console.log(
    `rating: записано игроков ${ratings.length} → ${path.relative(process.cwd(), TARGET)}`,
  );
}

if (import.meta.main) await main();
