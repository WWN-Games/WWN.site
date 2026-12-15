/* ============================================================================
   WWN — синхронизация рейтинга игроков из Google Sheets.
   Запуск: node scripts/sync-rating.ts
   Данные для страницы /rating/: src/data/ratings.json.
   ============================================================================ */

import { readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";

const SHEET_ID = process.env.WWN_RATING_SHEET_ID ?? "1n3f2d6EtylTdEOuaCLwCy7khkk-vJodC";
const GID = process.env.WWN_RATING_GID ?? "303803870";
const SOURCE = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:json&gid=${GID}`;
const TARGET = path.resolve(import.meta.dirname, "..", "src/data/ratings.json");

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
  nickname: ["ник"],
  rating: ["рейтинг"],
  wins: ["победы"],
  losses: ["поражения"],
  games: ["игр"],
  winRate: ["win-rate", "winrate"],
  lossesTotalCost: ["потери всего ($)", "потери всего"],
  lossesTotalUnits: ["потери юнитов всего"],
  place: ["место"],
};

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
          if (key === "nickname" && header.endsWith("ник")) return true;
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
  "Файл обновляется scripts/sync-rating.ts и автоматически при сборке сайта; вручную не редактировать.",
];

async function fetchSheet(): Promise<GvizPayload> {
  const response = await fetch(SOURCE);
  if (!response.ok) throw new Error(`Google Sheets вернул HTTP ${response.status}`);
  const raw = await response.text();
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("Не удалось разобрать ответ Google Sheets");
  return JSON.parse(raw.slice(start, end + 1)) as GvizPayload;
}

export function buildRatings(
  payload: GvizPayload,
  existingRatings: ReadonlyArray<Record<string, unknown>> = [],
): Array<Record<string, unknown>> {
  const indexes = columnIndexes(payload.table.cols);
  const usedIds = new Set<string>();
  const existingByNickname = new Map<string, string[]>();
  for (const item of existingRatings) {
    if (typeof item.id !== "string" || typeof item.nickname !== "string") continue;
    const key = item.nickname.trim().toLowerCase();
    if (!key) continue;
    const ids = existingByNickname.get(key) ?? [];
    ids.push(item.id);
    existingByNickname.set(key, ids);
  }
  const ratings: Array<Record<string, unknown>> = [];

  for (const row of payload.table.rows) {
    const nickname = textValue(cellValue(row, indexes.nickname ?? -1));
    if (!nickname || nickname.toLowerCase() === "ник") continue;

    const queue = existingByNickname.get(nickname.toLowerCase());
    let id: string | undefined;
    while (queue?.length) {
      const candidate = queue.shift();
      if (candidate && !usedIds.has(candidate)) {
        id = candidate;
        break;
      }
    }
    if (id) usedIds.add(id);
    else id = makeId(nickname, usedIds);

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

async function main(): Promise<void> {
  let payload: GvizPayload;
  try {
    payload = await fetchSheet();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (process.env.WWN_RATING_ALLOW_FAIL === "1") {
      console.warn(`rating: не удалось обновить данные, оставляю прежние: ${message}`);
      return;
    }
    throw error;
  }

  let previous = "";
  try {
    previous = await readFile(TARGET, "utf8");
  } catch {
    // Первый запуск: файла может не быть.
  }
  let existingRatings: Record<string, unknown>[] = [];
  try {
    const parsed = JSON.parse(previous) as { ratings?: unknown };
    if (Array.isArray(parsed.ratings)) {
      existingRatings = parsed.ratings.filter(
        (entry): entry is Record<string, unknown> =>
          entry !== null && typeof entry === "object" && !Array.isArray(entry),
      );
    }
  } catch {
    // Повреждённый файл будет перезаписан с новыми id.
  }

  const ratings = buildRatings(payload, existingRatings);
  const next = `${JSON.stringify({ _schema: SCHEMA, ratings }, null, 2)}\n`;
  if (previous === next) {
    console.log(`rating: без изменений, игроков ${ratings.length}`);
    return;
  }
  const tmp = `${TARGET}.${process.pid}.tmp`;
  await writeFile(tmp, next, "utf8");
  await rename(tmp, TARGET);
  console.log(
    `rating: записано игроков ${ratings.length} → ${path.relative(process.cwd(), TARGET)}`,
  );
}

if (import.meta.main) await main();
