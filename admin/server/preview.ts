import { promises as fs } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { renderWikiMarkdownPreview } from "../../src/lib/markdown/pipeline.ts";
import type { Lang, PreviewResult } from "../shared/types.ts";
import { SITE_BASE, SITE_DEV_URL, SITE_ROOT } from "./config.ts";
import { HttpError } from "./http.ts";

async function previewCss(): Promise<string> {
  const [tokens, ui, baseRaw, wiki] = await Promise.all([
    fs.readFile(path.join(SITE_ROOT, "src/styles/tokens.css"), "utf8"),
    fs.readFile(path.join(SITE_ROOT, "src/styles/ui.css"), "utf8"),
    fs.readFile(path.join(SITE_ROOT, "src/styles/style.css"), "utf8"),
    fs.readFile(path.join(SITE_ROOT, "src/styles/wiki.css"), "utf8"),
  ]);
  const base = baseRaw.replace(/^@import\s+"\.\/(?:tokens|ui)\.css";\s*$/gm, "");
  return `${tokens}\n${ui}\n${base}\n${wiki}\n
@font-face {
  font-family: "Onest";
  src: url("/media/assets/fonts/onest-wght.woff2") format("woff2");
  font-weight: 100 900;
  font-style: normal;
  font-display: swap;
}
@font-face {
  font-family: "Science Gothic";
  src: url("/media/assets/fonts/science-gothic-latin.woff2") format("woff2");
  font-weight: 100 900;
  font-style: normal;
  font-display: swap;
}
@font-face {
  font-family: "Geist Mono";
  src: url("/media/assets/fonts/geist-mono-latin.woff2") format("woff2");
  font-weight: 100 900;
  font-style: normal;
  font-display: swap;
}
:root {
  --font-body: "Onest", system-ui, sans-serif;
  --font-display: "Science Gothic", sans-serif;
  --font-mono: "Geist Mono", ui-monospace, monospace;
}
html, body { min-height: 0; }
body {
  padding: 28px 30px 48px;
  background: var(--bg-0);
  overflow-x: hidden;
}
.article__body { max-width: none; }
.article__body > :first-child { margin-top: 0; }
.preview-empty { color: var(--muted); font: 14px var(--font-body); }
    `;
}

function rewriteHtml(html: string): string {
  return html
    .replaceAll('src="../../../../assets/', 'src="/media/assets/')
    .replaceAll('src="../../../assets/', 'src="/media/assets/')
    .replaceAll('src="../assets/', 'src="/media/public/')
    .replaceAll(`src="${SITE_BASE}/`, 'src="/media/public/')
    .replaceAll(`href="${SITE_BASE}/`, `href="${SITE_DEV_URL}/`)
    .replaceAll('href="../../../../assets/', 'href="/media/assets/')
    .replaceAll('href="../../../assets/', 'href="/media/assets/')
    .replaceAll('href="../assets/', 'href="/media/public/');
}

export async function renderPreview(input: {
  kind?: "wiki" | "tutorials" | undefined;
  lang: Lang;
  section: string;
  slug: string;
  body: string;
}): Promise<PreviewResult> {
  if (input.lang !== "ru" && input.lang !== "en") throw new HttpError(400, "Неизвестный язык");
  if (typeof input.body !== "string") throw new HttpError(400, "Нет текста статьи");

  const kind = input.kind === "tutorials" ? "tutorials" : "wiki";
  const slug = input.slug || (kind === "tutorials" ? "preview" : `${input.section}/preview`);
  const filePath = path.join(SITE_ROOT, "src/content", kind, input.lang, `${slug}.md`);

  let html: string;
  try {
    html = rewriteHtml(await renderWikiMarkdownPreview(input.body, pathToFileURL(filePath)));
  } catch (error) {
    throw new HttpError(400, "Не удалось отрендерить Markdown", [
      error instanceof Error ? error.message : String(error),
      "Проверьте ссылки и разметку.",
    ]);
  }

  return {
    html,
    css: await previewCss(),
  };
}
