/* ============================================================================
   WWN — hast-плагин: оформление статей.
   1. Внешние ссылки — новая вкладка + класс .wiki-link--external (стрелка ↗).
   2. Одиночные картинки → <figure class="article__figure"> с подписью из alt;
      группы картинок в абзаце → .article__gallery.
   3. Заголовки «Источники/См. также» и следующий список → .article__sources*.
   4. Сноски GFM — локализация подписи и обратных ссылок (wiki.notes,
      wiki.refBack).
   ============================================================================ */

import { defineHastPlugin, type HastNode } from "satteri";

import { t } from "../../i18n";
import { langOf } from "./file-context";

type HastElement = Extract<HastNode, { type: "element" }>;

const SOURCE_TITLES = new Set([
  "источники",
  "ссылки",
  "внешние ссылки",
  "см. также",
  "sources",
  "links",
  "external links",
  "see also",
  "references",
]);

function classesOf(node: HastElement): string[] {
  const existing: unknown = node.properties?.className;
  if (Array.isArray(existing)) return existing.map(String);
  if (typeof existing === "string") return existing.split(/\s+/).filter(Boolean);
  return [];
}

function withClass(node: HastElement, className: string): string[] {
  const classes = classesOf(node);
  if (!classes.includes(className)) classes.push(className);
  return classes;
}

function nextElementSibling(parent: HastNode, index: number): HastElement | undefined {
  if (!("children" in parent) || !Array.isArray(parent.children)) return undefined;
  for (let i = index + 1; i < parent.children.length; i += 1) {
    const child = parent.children[i];
    if (!child) continue;
    if (child.type === "text") {
      if (child.value.trim() === "") continue;
      return undefined;
    }
    return child.type === "element" ? child : undefined;
  }
  return undefined;
}

export const articleFeaturesPlugin = defineHastPlugin({
  name: "article-features",
  element: [
    {
      filter: ["a"],
      visit(node, ctx) {
        const lang = langOf(ctx.fileURL);
        const classes = node.properties?.className;
        if (Array.isArray(classes) && classes.includes("article__anchor")) {
          ctx.setProperty(node, "ariaLabel", t(lang, "wiki.anchor"));
          return;
        }
        if (node.properties?.dataFootnoteBackref !== undefined) {
          ctx.setProperty(node, "ariaLabel", t(lang, "wiki.refBack"));
          return;
        }
        const href = node.properties?.href;
        if (typeof href !== "string" || !/^https?:\/\//i.test(href)) return;
        ctx.setProperty(node, "target", "_blank");
        const existingRel: unknown = node.properties?.rel;
        const rel = Array.isArray(existingRel)
          ? existingRel.map(String)
          : typeof existingRel === "string"
            ? existingRel.split(/\s+/).filter(Boolean)
            : [];
        ctx.setProperty(node, "rel", [...new Set([...rel, "noopener", "noreferrer"])]);
        ctx.setProperty(node, "className", withClass(node, "wiki-link--external"));
      },
    },
    {
      filter: ["p"],
      visit(node, ctx) {
        const images = node.children.filter(
          (child): child is HastElement => child.type === "element" && child.tagName === "img",
        );
        if (!images.length) return;
        const hasOtherContent = node.children.some((child) => {
          if (child.type === "text") return child.value.trim() !== "";
          return !(child.type === "element" && child.tagName === "img");
        });
        if (hasOtherContent) return;

        if (images.length === 1) {
          const image = images[0];
          if (!image) return;
          const alt = typeof image.properties?.alt === "string" ? image.properties.alt : "";
          return {
            type: "element",
            tagName: "figure",
            properties: { className: ["article__figure"] },
            children: alt
              ? [
                  image,
                  {
                    type: "element",
                    tagName: "figcaption",
                    properties: {},
                    children: [{ type: "text", value: alt }],
                  },
                ]
              : [image],
          };
        }
        ctx.setProperty(node, "className", withClass(node, "article__gallery"));
        return;
      },
    },
    {
      filter: ["h2", "h3"],
      visit(node, ctx) {
        if (!SOURCE_TITLES.has(ctx.textContent(node).trim().toLowerCase())) return;
        ctx.setProperty(node, "className", withClass(node, "article__sources-title"));
        const parent = ctx.parent(node);
        const index = ctx.indexOf(node);
        if (!parent || index === undefined) return;
        const next = nextElementSibling(parent, index);
        if (next && (next.tagName === "ul" || next.tagName === "ol")) {
          ctx.setProperty(next, "className", withClass(next, "article__sources"));
        }
      },
    },
    {
      filter: ["section"],
      visit(node, ctx) {
        if (node.properties?.dataFootnotes === undefined) return;
        const lang = langOf(ctx.fileURL);
        const label = node.children.find(
          (child): child is HastElement => child.type === "element" && child.tagName === "h2",
        );
        if (label) {
          ctx.setField(label, "children", [{ type: "text", value: t(lang, "wiki.notes") }]);
        }
      },
    },
  ],
});
