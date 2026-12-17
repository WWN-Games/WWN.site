/* ============================================================================
   WWN — подписи поисковой панели для вики и туториалов.
   Собираются на сборке и передаются в Svelte-остров пропсом labels.
   ============================================================================ */

import { t } from "../i18n";
import type { Lang } from "./site";

type SearchScope = "wiki" | "tutorials";

export function searchLabels(lang: Lang, scope: SearchScope) {
  const titles =
    scope === "tutorials"
      ? {
          title: t(lang, "tutorials.search.title"),
          placeholder: t(lang, "tutorials.search.placeholder"),
          empty: t(lang, "tutorials.search.empty"),
        }
      : {
          title: t(lang, "wiki.search.title"),
          placeholder: t(lang, "wiki.search.placeholder"),
          empty: t(lang, "wiki.search.empty"),
        };

  return {
    ...titles,
    close: t(lang, "gallery.close"),
    hint: t(lang, "wiki.search.hint"),
    found: t(lang, "wiki.search.found"),
    all: t(lang, "wiki.search.all"),
    recent: t(lang, "wiki.search.recent"),
    more: t(lang, "wiki.search.more"),
    loadError: t(lang, "wiki.loadError.desc"),
  };
}
