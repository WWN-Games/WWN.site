import { todayIso } from "../shared/date.ts";
import { extractYouTubeId, parseYouTubeDate } from "../shared/youtube.ts";
import { HttpError } from "./http.ts";

export interface YouTubeMetadata {
  youtubeId: string;
  title: string;
  date: string;
}

const REQUEST_TIMEOUT_MS = 15_000;
const REQUEST_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36",
  "Accept-Language": "en-US,en;q=0.9",
};

async function fetchYouTube(url: string, headers: Record<string, string>): Promise<Response> {
  try {
    return await fetch(url, {
      headers: { ...REQUEST_HEADERS, ...headers },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new HttpError(502, `Не удалось подключиться к YouTube: ${reason}`);
  }
}

/** Получает название и дату публикации ролика по id или ссылке. */
export async function fetchYouTubeMetadata(input: string): Promise<YouTubeMetadata> {
  const youtubeId = extractYouTubeId(input);
  if (!youtubeId) throw new HttpError(400, "Некорректный YouTube ID или ссылка");

  const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(
    `https://www.youtube.com/watch?v=${youtubeId}`,
  )}&format=json`;
  const oembedResponse = await fetchYouTube(oembedUrl, { Accept: "application/json" });
  if (!oembedResponse.ok) {
    if ([401, 403, 404].includes(oembedResponse.status)) {
      throw new HttpError(404, "Видео YouTube не найдено или недоступно");
    }
    throw new HttpError(502, `YouTube вернул HTTP ${oembedResponse.status}`);
  }
  let oembed: unknown;
  try {
    oembed = await oembedResponse.json();
  } catch (error) {
    throw new HttpError(502, "Не удалось разобрать ответ YouTube", [
      error instanceof Error ? error.message : String(error),
    ]);
  }
  const title =
    oembed !== null &&
    typeof oembed === "object" &&
    "title" in oembed &&
    typeof oembed.title === "string"
      ? oembed.title.trim()
      : "";
  if (!title) throw new HttpError(502, "YouTube не вернул название видео");

  let date: string | undefined;
  try {
    const pageResponse = await fetchYouTube(
      `https://www.youtube.com/watch?v=${youtubeId}&hl=en&gl=US`,
      { Accept: "text/html", Cookie: "CONSENT=YES+1" },
    );
    if (pageResponse.ok) date = parseYouTubeDate(await pageResponse.text());
  } catch {
    // Дата не критична для запроса: ниже подставим сегодняшнюю дату.
  }

  return { youtubeId, title, date: date ?? todayIso() };
}
