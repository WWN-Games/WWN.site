/* ============================================================================
   WWN — опубликованные новости для главной и страницы новостей.
   ============================================================================ */

import { getCollection } from "astro:content";

import { sortNews } from "./news";
import type { NewsItem } from "./schemas";

export async function getPublishedNews(): Promise<NewsItem[]> {
  return (await getCollection("news"))
    .filter((entry) => !entry.data.draft)
    .map((entry) => entry.data)
    .toSorted(sortNews);
}
