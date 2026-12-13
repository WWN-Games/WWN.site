import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

interface Upgrade {
  units: string[];
  cost: number;
  energy: number;
  time: number;
}

interface Card {
  id: string;
  upgrade?: Upgrade;
}

function load(file: string, key: string): Card[] {
  const text = readFileSync(new URL(`../../src/data/${file}`, import.meta.url), "utf8");
  return (JSON.parse(text) as Record<string, Card[]>)[key] ?? [];
}

const all = [
  ...load("units.json", "units"),
  ...load("buildings.json", "buildings"),
  ...load("misc.json", "misc"),
];

function card(id: string): Card {
  const found = all.find((entry) => entry.id === id);
  expect(found, `карточка ${id}`).toBeDefined();
  if (!found) throw new Error(`нет карточки ${id}`);
  return found;
}

describe("улучшения карточек", () => {
  it("импортирует цепочки улучшений с ценой и временем", () => {
    expect(card("airfzr").upgrade).toEqual({
      units: ["airfzrt2"],
      cost: 1600,
      energy: 0,
      time: 80,
    });
    expect(card("tanks").upgrade).toEqual({
      units: ["tankst2"],
      cost: 1500,
      energy: 0,
      time: 75,
    });
    expect(card("starlet-construction").upgrade).toEqual({
      units: ["starlet"],
      cost: 15000,
      energy: 0,
      time: 250,
    });
    expect(card("fenearthq").upgrade).toEqual({
      units: ["fenearthq1"],
      cost: 1500,
      energy: 0,
      time: 40,
    });
    expect(card("protonhq").upgrade).toEqual({
      units: ["protonhq2"],
      cost: 2000,
      energy: 3500,
      time: 85,
    });
  });

  it("не считает смену состояния улучшением", () => {
    expect(card("detraider").upgrade).toBeUndefined();
    expect(card("sorpariz").upgrade).toBeUndefined();
    expect(card("universal").upgrade).toBeUndefined();
  });

  it("все цели зарегистрированы и не совпадают с самой карточкой", () => {
    const ids = new Set(all.map((entry) => entry.id));
    for (const entry of all) {
      for (const target of entry.upgrade?.units ?? []) {
        expect(ids.has(target), `${entry.id} → ${target}`).toBe(true);
        expect(target).not.toBe(entry.id);
      }
    }
  });
});
