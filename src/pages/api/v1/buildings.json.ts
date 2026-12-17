import { getCollection } from "astro:content";
import type { APIRoute } from "astro";

import { withDerivedCard } from "@/lib/cards";

import { byId, jsonResponse } from "./_shared";

export const GET: APIRoute = async () => {
  const entries = await getCollection("buildings");
  const items = entries.map((entry) => withDerivedCard(entry.data)).toSorted(byId);
  return jsonResponse(items);
};
