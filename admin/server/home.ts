import path from "node:path";

import { type HomeData, homeSchema } from "../../src/lib/schemas.ts";
import { SITE_ROOT } from "./config.ts";
import { atomicWrite, HttpError, readJson } from "./http.ts";
import { runValidation } from "./validation.ts";

const HOME_FILE = path.join(SITE_ROOT, "src", "data", "home.json");

function issuesOf(error: { issues: Array<{ path: PropertyKey[]; message: string }> }): string[] {
  return error.issues.map((issue) => {
    const at = issue.path.map(String).join(".");
    return `${at ? `${at}: ` : ""}${issue.message}`;
  });
}

export async function readHome(): Promise<HomeData> {
  const parsed = homeSchema.safeParse(await readJson<unknown>(HOME_FILE));
  if (!parsed.success) {
    throw new HttpError(500, "Некорректные настройки главной", issuesOf(parsed.error));
  }
  return parsed.data;
}

export async function saveHome(input: unknown): Promise<{
  home: HomeData;
  validation: ReturnType<typeof runValidation>;
}> {
  const parsed = homeSchema.safeParse(input);
  if (!parsed.success) {
    throw new HttpError(400, "Проверьте настройки главной", issuesOf(parsed.error));
  }
  const data = parsed.data;
  const home: HomeData = {
    version: data.version,
    status: data.status,
    links: {
      steam: data.links.steam,
      drive: data.links.drive,
      discord: data.links.discord,
      telegram: data.links.telegram,
      youtubeRu: data.links.youtubeRu,
      youtubeEn: data.links.youtubeEn,
    },
  };
  await atomicWrite(HOME_FILE, `${JSON.stringify(home, null, 2)}\n`);
  return { home, validation: runValidation() };
}
