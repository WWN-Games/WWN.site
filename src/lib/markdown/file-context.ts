/* ============================================================================
   WWN — контекст файла для markdown-плагинов.
   Sätteri передаёт URL документа, от него определяем язык статьи.
   ============================================================================ */

import type { Lang } from "../site";

export function filePathOf(fileURL: URL | undefined): string {
  if (!fileURL) return "";
  return decodeURIComponent(fileURL.pathname).split("\\").join("/");
}

export function langOf(fileURL: URL | undefined): Lang {
  const normalized = filePathOf(fileURL);
  const match = normalized.match(/(?:^|\/)content\/(?:wiki|tutorials)\/(ru|en)\//);
  return match?.[1] === "en" ? "en" : "ru";
}
