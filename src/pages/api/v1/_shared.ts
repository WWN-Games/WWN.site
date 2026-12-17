/* ============================================================================
   WWN API v1 — общий конверт ответа для статических JSON-эндпоинтов.
   Все эндпоинты отдают: { schemaVersion, generatedAt, count, items }.
   ============================================================================ */

const API_SCHEMA_VERSION = 3;

const API_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "public, max-age=3600",
} as const;

interface ApiEnvelope<T> {
  schemaVersion: number;
  generatedAt: string;
  count: number;
  items: T[];
}

/** Идентификаторы живых цифр stats.json (см. src/lib/stats.ts). */
export const STAT_IDS = [
  "buildings",
  "cards",
  "factions",
  "maps",
  "misc",
  "tags",
  "units",
] as const;

/** Стабильный порядок по id. */
export function byId<T extends { id: string }>(a: T, b: T): number {
  if (a.id < b.id) return -1;
  if (a.id > b.id) return 1;
  return 0;
}

export function jsonResponse<T>(items: T[]): Response {
  const payload: ApiEnvelope<T> = {
    schemaVersion: API_SCHEMA_VERSION,
    generatedAt: new Date().toISOString(),
    count: items.length,
    items,
  };
  return Response.json(payload, { headers: API_HEADERS });
}

/** Общий ответ для коллекции Astro: сортировка по id и необязательное преобразование. */
export function jsonCollection<T extends { id: string }, R extends { id: string } = T>(
  entries: ReadonlyArray<{ data: T }>,
  derive?: (data: T) => R,
): Response {
  const items = entries
    .map((entry) => (derive ? derive(entry.data) : (entry.data as unknown as R)))
    .toSorted(byId);
  return jsonResponse(items);
}
