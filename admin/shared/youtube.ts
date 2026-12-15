import { isRealDate } from "./date.ts";

const YOUTUBE_ID_PATTERN = /^[A-Za-z0-9_-]{6,20}$/;
const MONTHS: Record<string, string> = {
  jan: "01",
  feb: "02",
  mar: "03",
  apr: "04",
  may: "05",
  jun: "06",
  jul: "07",
  aug: "08",
  sep: "09",
  oct: "10",
  nov: "11",
  dec: "12",
};

/** Достаёт id ролика из ссылки YouTube или из самого id. */
export function extractYouTubeId(value: string): string | null {
  const raw = value.trim();
  if (!raw) return null;
  if (YOUTUBE_ID_PATTERN.test(raw)) return raw;

  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    return null;
  }
  const host = url.hostname
    .toLowerCase()
    .replace(/^www\./, "")
    .replace(/^m\./, "");
  let candidate: string | null = null;
  if (host === "youtu.be") {
    candidate = url.pathname.split("/").filter(Boolean)[0] ?? null;
  } else if (
    host === "youtube.com" ||
    host.endsWith(".youtube.com") ||
    host === "youtube-nocookie.com"
  ) {
    if (url.pathname === "/watch") {
      candidate = url.searchParams.get("v");
    } else {
      const segments = url.pathname.split("/").filter(Boolean);
      if (["shorts", "embed", "live", "v"].includes(segments[0] ?? "")) {
        candidate = segments[1] ?? null;
      }
    }
  }
  return candidate && YOUTUBE_ID_PATTERN.test(candidate) ? candidate : null;
}

function normalizeYouTubeDate(value: string): string | undefined {
  const trimmed = value.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
    const iso = trimmed.slice(0, 10);
    return isRealDate(iso) ? iso : undefined;
  }
  const us = /^([A-Za-z]{3})\s+(\d{1,2}),\s+(\d{4})$/.exec(trimmed);
  if (us?.[1] && us[2] && us[3]) {
    const month = MONTHS[us[1].toLowerCase()];
    if (month) {
      const iso = `${us[3]}-${month}-${us[2].padStart(2, "0")}`;
      if (isRealDate(iso)) return iso;
    }
  }
  const parsed = Date.parse(trimmed);
  if (Number.isNaN(parsed)) return undefined;
  const iso = new Date(parsed).toISOString().slice(0, 10);
  return isRealDate(iso) ? iso : undefined;
}

/** Ищет дату публикации в HTML страницы ролика YouTube. */
export function parseYouTubeDate(html: string): string | undefined {
  const patterns = [
    /<meta[^>]+itemprop=["']datePublished["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+itemprop=["']datePublished["']/i,
    /<meta[^>]+property=["']article:published_time["'][^>]+content=["']([^"']+)["']/i,
    /"(?:uploadDate|publishDate|datePublished)"\s*:\s*"([^"]+)"/i,
    /"(?:dateText|publishDate)"\s*:\s*\{\s*"simpleText"\s*:\s*"([^"]+)"/i,
  ];
  for (const pattern of patterns) {
    const match = pattern.exec(html);
    if (!match?.[1]) continue;
    const date = normalizeYouTubeDate(match[1]);
    if (date) return date;
  }
  return undefined;
}
