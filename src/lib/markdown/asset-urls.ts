/* ============================================================================
   WWN — hast-плагин: пути к публичным ассетам из сырого HTML в Markdown.
   «../assets/audio/x.mp3» → /WWN.site/audio/x.mp3
   Сырой HTML без rawHtml остаётся raw-узлами, поэтому обходим оба вида.
   (картинки в Markdown обрабатывает image-пайплайн Astro — их не трогаем).
   ============================================================================ */

import { defineHastPlugin } from "satteri";

import { href } from "../site";

const ASSET = /^\.\.\/assets\/(.+)$/;
const RAW_ATTR = /\b(src|href|poster)=(["'])(\.\.\/assets\/[^"']+)\2/g;

function rewrite(value: string): string {
  const match = value.match(ASSET);
  return match?.[1] ? href(match[1]) : value;
}

export const assetUrlsPlugin = defineHastPlugin({
  name: "asset-urls",
  element: {
    filter: ["a", "audio", "source", "video"],
    visit(node, ctx) {
      const isLink = node.tagName === "a";
      const key = isLink ? "href" : "src";
      const value = node.properties?.[key];
      if (typeof value === "string") {
        const rewritten = rewrite(value);
        if (rewritten !== value) ctx.setProperty(node, key, rewritten);
      }
      const poster = node.properties?.poster;
      if (typeof poster === "string") {
        const rewritten = rewrite(poster);
        if (rewritten !== poster) ctx.setProperty(node, "poster", rewritten);
      }
    },
  },
  raw(node, ctx) {
    const rewritten = node.value.replace(
      RAW_ATTR,
      (_match: string, attr: string, quote: string, path: string) =>
        `${attr}=${quote}${rewrite(path)}${quote}`,
    );
    if (rewritten !== node.value) ctx.setField(node, "value", rewritten);
  },
});
