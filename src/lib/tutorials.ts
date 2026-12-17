/* ============================================================================
   WWN — доступ к контенту туториалов на сборке.
   Отдельная коллекция: хаб, сайдбар, пейджер и поиск не пересекаются с вики.
   ============================================================================ */

import { type CollectionEntry, getCollection } from "astro:content";

import { type Lang, localeHref } from "./site";

export type TutorialEntry = CollectionEntry<"tutorials">;
type PublishedTutorialEntry = TutorialEntry & { data: { draft: false } };

/** Черновики видны только в dev; в продакшене они не собираются вовсе. */
const includeDrafts = import.meta.env.DEV;

export function tutorialLang(entry: TutorialEntry): Lang {
  return entry.id.startsWith("en/") ? "en" : "ru";
}

/** «bug» из id «ru/bug». */
export function tutorialSlug(entry: TutorialEntry): string {
  return entry.id.replace(/^(ru|en)\//, "");
}

export function tutorialHref(entry: TutorialEntry): string {
  return localeHref(tutorialLang(entry), `tutorials/${tutorialSlug(entry)}/`);
}

function byOrder(a: TutorialEntry, b: TutorialEntry): number {
  return a.data.order - b.data.order || a.data.title.localeCompare(b.data.title);
}

const entriesCache = new Map<Lang, Promise<TutorialEntry[]>>();
const publishedCache = new Map<Lang, Promise<PublishedTutorialEntry[]>>();

async function loadEntries(lang: Lang): Promise<TutorialEntry[]> {
  const entries = await getCollection("tutorials");
  return entries
    .filter((entry) => tutorialLang(entry) === lang)
    .filter((entry) => includeDrafts || !entry.data.draft)
    .toSorted(byOrder);
}

/** Все туториалы языка (в dev — включая черновики), по order. */
export async function getTutorialEntries(lang: Lang): Promise<TutorialEntry[]> {
  if (import.meta.env.DEV) return loadEntries(lang);
  let promise = entriesCache.get(lang);
  if (!promise) {
    promise = loadEntries(lang).catch((error: unknown) => {
      entriesCache.delete(lang);
      throw error;
    });
    entriesCache.set(lang, promise);
  }
  return promise;
}

export async function getPublishedTutorials(lang: Lang): Promise<PublishedTutorialEntry[]> {
  if (import.meta.env.DEV) {
    const entries = await getTutorialEntries(lang);
    return entries.filter((entry): entry is PublishedTutorialEntry => !entry.data.draft);
  }
  let promise = publishedCache.get(lang);
  if (!promise) {
    promise = getTutorialEntries(lang)
      .then((entries) =>
        entries.filter((entry): entry is PublishedTutorialEntry => !entry.data.draft),
      )
      .catch((error: unknown) => {
        publishedCache.delete(lang);
        throw error;
      });
    publishedCache.set(lang, promise);
  }
  return promise;
}

/** Предыдущий/следующий опубликованный туториал. */
export async function getTutorialPager(
  lang: Lang,
  slug: string,
): Promise<{ prev: TutorialEntry | undefined; next: TutorialEntry | undefined }> {
  const published = await getPublishedTutorials(lang);
  const index = published.findIndex((entry) => tutorialSlug(entry) === slug);
  if (index === -1) return { prev: undefined, next: undefined };
  return { prev: published[index - 1], next: published[index + 1] };
}
