/* ============================================================================
   WWN — проверка файлов в public/ на этапе сборки.
   Один кэшированный помощник вместо existsSync/path в каждом компоненте.
   ============================================================================ */

import { existsSync } from "node:fs";
import path from "node:path";

const PUBLIC_ROOT = path.resolve("public");
const cache = new Map<string, boolean>();

/** Есть ли файл по пути относительно public/ (например, "img/maps/arena.avif"). */
export function publicAssetExists(relativePath: string): boolean {
  const clean = relativePath.replace(/^\/+/, "");
  const cached = cache.get(clean);
  if (cached !== undefined) return cached;
  const exists = existsSync(path.join(PUBLIC_ROOT, clean));
  cache.set(clean, exists);
  return exists;
}
