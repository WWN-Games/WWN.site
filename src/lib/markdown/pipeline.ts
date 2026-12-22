/* ============================================================================
   WWN — единый markdown-пайплайн на Sätteri для Astro и preview в админке.
   Порядок плагинов и опции живут в одном месте.
   ============================================================================ */

import { satteri, satteriHeadingIdsPlugin } from "@astrojs/markdown-satteri";
import { markdownToHtml } from "satteri";

import { articleFeaturesPlugin } from "./article-features";
import { assetUrlsPlugin } from "./asset-urls";
import { headingAnchorsPlugin } from "./heading-anchors";
import { wikiLinksPlugin } from "./wiki-links";

/* Как и в прежнем unified-пайплайне Astro, включена «умная» типографика. */
const FEATURES = { smartPunctuation: true } as const;

function mdastPlugins() {
  return [wikiLinksPlugin];
}

function hastPlugins() {
  return [satteriHeadingIdsPlugin(), headingAnchorsPlugin, assetUrlsPlugin, articleFeaturesPlugin];
}

export function wikiMarkdownProcessor() {
  return satteri({
    mdastPlugins: mdastPlugins(),
    hastPlugins: hastPlugins(),
    features: { ...FEATURES },
  });
}

/** Preview в админке: HTML без Astro-обработки картинок и подсветки Shiki. */
export async function renderWikiMarkdownPreview(markdown: string, fileURL: URL): Promise<string> {
  const { html } = await markdownToHtml(markdown, {
    mdastPlugins: mdastPlugins(),
    hastPlugins: hastPlugins(),
    features: { ...FEATURES },
    fileURL,
  });
  return html;
}
