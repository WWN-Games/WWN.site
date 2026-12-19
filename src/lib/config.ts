/* ============================================================================
   WWN — конфигурация проекта: версия мода и внешние ссылки.
   Источник данных — src/data/home.json, редактируется в админке.
   ============================================================================ */

import homeData from "../data/home.json";

export const WWN_VERSION = homeData.version;
export const WWN_VERSION_STATUS = homeData.status;
export const LINKS = homeData.links;

export function youtubeFor(lang: "ru" | "en"): string {
  return lang === "ru" ? LINKS.youtubeRu : LINKS.youtubeEn;
}
