import type { APIRoute } from "astro";

import { loadDatabaseDetails } from "@/lib/database";

export const GET: APIRoute = async () =>
  Response.json(
    { items: await loadDatabaseDetails("ru") },
    { headers: { "Cache-Control": "public, max-age=3600" } },
  );
