/* ============================================================================
   WWN — JSON-LD для страниц-каталогов. Один формат для карт, новостей,
   рейтинга, видео и подвигов.
   ============================================================================ */

import { href, type Lang, localizedCanonical, SITE } from "./site";

const SCHEMA_CONTEXT = "https://schema.org";

interface Options {
  lang: Lang;
  /** Путь без base и языка: "maps/". */
  path: string;
  title: string;
  description: string;
  count: number;
}

export function collectionJsonLd({ lang, path, title, description, count }: Options) {
  return {
    "@context": SCHEMA_CONTEXT,
    "@type": "CollectionPage",
    name: title,
    description,
    url: localizedCanonical(lang, path),
    inLanguage: lang,
    mainEntity: { "@type": "ItemList", numberOfItems: count },
  };
}

interface HubOptions {
  lang: Lang;
  /** Путь без base и языка: "wiki/". */
  path: string;
  title: string;
  description: string;
}

/** Хаб раздела: WebSite + CollectionPage. */
export function hubJsonLd({ lang, path, title, description }: HubOptions) {
  const siteUrl = `${SITE}${href("")}`;
  return {
    "@context": SCHEMA_CONTEXT,
    "@graph": [
      { "@type": "WebSite", name: "WWN", url: siteUrl, inLanguage: lang },
      {
        "@type": "CollectionPage",
        name: title,
        description,
        url: localizedCanonical(lang, path),
        inLanguage: lang,
        isPartOf: { "@type": "WebSite", name: "WWN", url: siteUrl },
      },
    ],
  };
}

interface ArticleOptions {
  lang: Lang;
  title: string;
  description: string;
  /** Путь без base и языка: "wiki/lore/history/". */
  path: string;
  updated: string;
  breadcrumbs: readonly { name: string; item?: string | undefined }[];
}

/** Статья вики или туториал: Article + BreadcrumbList. */
export function articleJsonLd({
  lang,
  title,
  description,
  path,
  updated,
  breadcrumbs,
}: ArticleOptions) {
  const pageUrl = localizedCanonical(lang, path);
  const siteUrl = `${SITE}${href("")}`;
  return {
    "@context": SCHEMA_CONTEXT,
    "@graph": [
      {
        "@type": "Article",
        headline: title,
        description,
        inLanguage: lang,
        dateModified: new Date(updated).toISOString(),
        mainEntityOfPage: pageUrl,
        isPartOf: { "@type": "WebSite", name: "WWN", url: siteUrl },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: breadcrumbs.map((breadcrumb, index) => ({
          "@type": "ListItem",
          position: index + 1,
          name: breadcrumb.name,
          ...(breadcrumb.item ? { item: breadcrumb.item } : {}),
        })),
      },
    ],
  };
}
