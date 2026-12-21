/* ============================================================================
   WWN — чистые функции поиска, фильтрации и сортировки базы.
   Используются Svelte-островом и unit-тестами. Без DOM и без Astro.
   ============================================================================ */

import { hasMatchingWeapon, type WeaponTagSource } from "./card-stats";
import type { ExplorerItem, SortDirection, SortKey } from "./database";
import type { TagMatchMode } from "./database-constants";
import { collator, foldSearch } from "./utils";

interface DatabaseFilters {
  query: string;
  faction: string;
  tags: string[];
  tagMode: TagMatchMode;
  weaponTags: string[];
  weaponTagMode: TagMatchMode;
}

/** Поиск по токенам: «акула пво» находит карточку, где слова идут не подряд. */
export function searchTokens(query: string): string[] {
  return foldSearch(query).trim().split(/\s+/).filter(Boolean);
}

export interface FilterableExplorerItem {
  searchText: string;
  faction: string;
  tags: string[];
  weapons?: readonly WeaponTagSource[] | undefined;
}

export interface SortableExplorerItem {
  name: string;
  fullCost: number;
  buildTime: number;
  hp: number;
  shield: number;
  armor: number;
  dps: number;
  mainDps: number;
  speed: number;
  range: number;
  vision: number;
}

export type SearchableExplorerItem = ExplorerItem & { searchText: string };

function matchesSearch(item: FilterableExplorerItem, tokens: readonly string[]): boolean {
  return tokens.every((token) => item.searchText.includes(token));
}

export function filterItems<T extends FilterableExplorerItem>(
  items: readonly T[],
  filters: DatabaseFilters,
): T[] {
  const tokens = searchTokens(filters.query);
  return items.filter((item) => {
    if (tokens.length && !matchesSearch(item, tokens)) return false;
    if (filters.faction !== "all" && item.faction !== filters.faction) return false;
    if (
      filters.weaponTags.length > 0 &&
      !hasMatchingWeapon(item.weapons, filters.weaponTags, filters.weaponTagMode)
    ) {
      return false;
    }
    if (filters.tags.length === 0) return true;
    const matchesTags =
      filters.tagMode === "any"
        ? filters.tags.some((id) => item.tags.includes(id))
        : filters.tags.every((id) => item.tags.includes(id));
    return matchesTags;
  });
}

/** Сортировка без мутации входного массива; имя — стабильный tie-breaker. */
export function sortItems<T extends SortableExplorerItem>(
  items: readonly T[],
  sort: SortKey,
  direction: SortDirection,
  lang: "ru" | "en",
): T[] {
  const collate = collator(lang);
  const compareName = (a: SortableExplorerItem, b: SortableExplorerItem): number =>
    collate.compare(a.name, b.name);
  const sign = direction === "asc" ? 1 : -1;

  if (sort === "name") {
    return items.toSorted((a, b) => sign * compareName(a, b));
  }

  const key = sort;
  return items.toSorted((a, b) => {
    const left = key === "dps" ? a.mainDps : a[key];
    const right = key === "dps" ? b.mainDps : b[key];
    const diff = (left ?? 0) - (right ?? 0);
    return diff ? sign * diff : compareName(a, b);
  });
}
