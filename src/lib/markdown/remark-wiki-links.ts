/* ============================================================================
   remark-плагин: внутренние .md-ссылки → реальные URL вики и туториалов.
   «../lore/history.md» → /WWN.site/wiki/lore/history/
   «stun.md» (из туториала) → /WWN.site/tutorials/stun/
   «../tutorials/bug.md» (из вики) → /WWN.site/tutorials/bug/
   EN-контент ведёт на /en/wiki/... или /en/tutorials/....
   ============================================================================ */

import type { Root } from "mdast";
import { visit } from "unist-util-visit";
import type { VFile } from "vfile";

import { href } from "../site";

const MD_LINK = /^(.+?)\.md(#.*)?$/i;

export function remarkWikiLinks() {
  return (tree: Root, file: VFile) => {
    const filePath = (file.path ?? "").split("\\").join("/");
    let relative: string | undefined;
    let isTutorial = false;
    if (filePath.includes("/content/wiki/")) {
      relative = filePath.split("/content/wiki/")[1];
    } else if (filePath.includes("/content/tutorials/")) {
      relative = filePath.split("/content/tutorials/")[1];
      isTutorial = true;
    }
    // Markdown вне контента (например, страницы документации) не трогаем.
    if (!relative) return;
    const [lang, ...rest] = relative.split("/");
    if (lang !== "ru" && lang !== "en") return;
    // Туториалы лежат плоско, но логически живут в виртуальной папке tutorials,
    // поэтому ссылки «../factions/fenearth.md» и «stun.md» работают одинаково.
    const dir = isTutorial
      ? ["tutorials", ...rest.slice(0, -1)].join("/")
      : rest.slice(0, -1).join("/");

    visit(tree, "link", (node) => {
      if (
        /^[a-z][a-z0-9+.-]*:/i.test(node.url) ||
        node.url.startsWith("#") ||
        node.url.startsWith("/")
      ) {
        return;
      }
      const match = node.url.match(MD_LINK);
      if (!match) return;
      const target = new URL(match[1] ?? "", `https://wwn.local/content/${lang}/${dir}/article.md`);
      const slug = target.pathname.replace(`/content/${lang}/`, "");
      const route = slug.startsWith("tutorials/") ? slug : `wiki/${slug}`;
      node.url = href(`${lang === "en" ? "en/" : ""}${route}/${match[2] ?? ""}`);
    });
  };
}
