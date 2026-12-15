export const ORDERED_COLLECTIONS = [
  "factions",
  "sections",
  "maps",
  "gallery",
  "videos",
  "feats",
  "news",
] as const;

export type OrderedCollection = (typeof ORDERED_COLLECTIONS)[number];

export function isOrderedCollection(value: string): value is OrderedCollection {
  return (ORDERED_COLLECTIONS as readonly string[]).includes(value);
}

/** Коллекции, где в списке админки порядок меняется перетаскиванием строк. */
export const DRAG_ORDER_COLLECTIONS = [
  "factions",
  "sections",
  "maps",
  "gallery",
  "videos",
  "feats",
] as const;

export function supportsDragOrder(value: string): boolean {
  return (DRAG_ORDER_COLLECTIONS as readonly string[]).includes(value);
}

/** Следующий порядковый номер для коллекции: максимум существующих + 1. */
export function nextOrder(items: ReadonlyArray<{ order?: number }>): number {
  const max = items.reduce((value, item) => {
    const order = typeof item.order === "number" && Number.isFinite(item.order) ? item.order : 0;
    return Math.max(value, order);
  }, 0);
  return max + 1;
}
