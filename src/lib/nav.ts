/* ============================================================================
   WWN — основная навигация сайта. Один список для шапки, мобильного меню
   и футера, чтобы разделы не расходились между собой.
   ============================================================================ */

import type { DictKey } from "../i18n";

interface NavItem {
  key: DictKey;
  /** Путь без base и языка: "wiki/". */
  path: string;
  /** Префикс пути для подсветки активного раздела. */
  section: string;
}

interface NavGroup {
  key: DictKey;
  items: readonly NavItem[];
}

type NavEntry = NavItem | NavGroup;

const LINKS = {
  news: { key: "nav.news", path: "news/", section: "news" },
  wiki: { key: "nav.wiki", path: "wiki/", section: "wiki" },
  tutorials: { key: "nav.tutorials", path: "tutorials/", section: "tutorials" },
  database: { key: "database.title", path: "database/", section: "database" },
  maps: { key: "nav.maps", path: "maps/", section: "maps" },
  gallery: { key: "nav.gallery", path: "gallery/", section: "gallery" },
  videos: { key: "nav.videos", path: "videos/", section: "videos" },
  feats: { key: "nav.feats", path: "feats/", section: "feats" },
  rating: { key: "nav.rating", path: "rating/", section: "rating" },
} as const satisfies Record<string, NavItem>;

/** Плоский список ссылок — для футера и других мест, где не нужны группы. */
export const NAV_ITEMS: readonly NavItem[] = [
  LINKS.news,
  LINKS.wiki,
  LINKS.tutorials,
  LINKS.database,
  LINKS.maps,
  LINKS.gallery,
  LINKS.videos,
  LINKS.feats,
  LINKS.rating,
];

/** Верхнее меню: одиночные ссылки и выпадающие группы. */
export const NAV_MENU: readonly NavEntry[] = [
  LINKS.news,
  { key: "nav.group.knowledge", items: [LINKS.wiki, LINKS.tutorials] },
  { key: "nav.group.catalog", items: [LINKS.database, LINKS.maps] },
  { key: "nav.group.media", items: [LINKS.gallery, LINKS.videos] },
  { key: "nav.group.community", items: [LINKS.feats, LINKS.rating] },
];
