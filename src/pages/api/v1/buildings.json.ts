import { getCollection } from "astro:content";
import type { APIRoute } from "astro";

import { withDerivedCard } from "@/lib/cards";

import { jsonCollection } from "./_shared";

export const GET: APIRoute = async () =>
  jsonCollection(await getCollection("buildings"), withDerivedCard);
