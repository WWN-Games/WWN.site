import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

interface Weapon {
  turret?: string;
  projectileCount?: number;
  projectileDelay?: number;
  fireDelay: number;
}

interface Card {
  id: string;
  weapons?: Weapon[];
}

function load(file: string, key: string): Card[] {
  const text = readFileSync(new URL(`../../src/data/${file}`, import.meta.url), "utf8");
  return (JSON.parse(text) as Record<string, Card[]>)[key] ?? [];
}

const units = load("units.json", "units");
const buildings = load("buildings.json", "buildings");

function weapon(cards: Card[], id: string, turret: string): Weapon {
  const card = cards.find((entry) => entry.id === id);
  expect(card, `карточка ${id}`).toBeDefined();
  const found = card?.weapons?.find(
    (entry) => entry.turret?.toLowerCase() === turret.toLowerCase(),
  );
  expect(found, `оружие ${id}/${turret}`).toBeDefined();
  if (!found) throw new Error(`нет оружия ${id}/${turret}`);
  return found;
}

describe("залпы и циклы ресурсов", () => {
  it("Дальнострел: 8 снарядов, интервал 0.1667 с, цикл энергии 6.6667 с", () => {
    const entry = weapon(units, "lr", "turret_1");
    expect(entry.projectileCount).toBe(8);
    expect(entry.projectileDelay).toBeCloseTo(0.1667, 4);
    expect(entry.fireDelay).toBeCloseTo(6.6667, 4);
  });

  it("Булёт: ресурс SORB и кредиты дают цикл 63 с", () => {
    const entry = weapon(units, "bulyotsp", "turret_44");
    expect(entry.projectileCount).toBe(1);
    expect(entry.fireDelay).toBe(63);
  });

  it("бомбардировщик: 4 снаряда на турель за 6.6667 с", () => {
    const entry = weapon(units, "bomfzr", "turret_1");
    expect(entry.projectileCount).toBe(4);
    expect(entry.projectileDelay).toBeCloseTo(0.1, 4);
    expect(entry.fireDelay).toBeCloseTo(6.6667, 4);
  });

  it("Турмеран: две турели тратят общий запас, по одному выстрелу", () => {
    const entry = weapon(units, "turmeran", "turret_00");
    expect(entry.projectileCount).toBe(1);
    expect(entry.fireDelay).toBeCloseTo(6.6667, 4);
  });

  it("Звёздочка: энергия и ресурс 50 дают 2 выстрела за 222.2222 с", () => {
    const entry = weapon(units, "starlet", "turret_main2");
    expect(entry.projectileCount).toBe(2);
    expect(entry.projectileDelay).toBe(1);
    expect(entry.fireDelay).toBeCloseTo(222.2222, 4);
  });

  it("Клин: 10 бомб за цикл перезарядки 64 с", () => {
    const entry = weapon(units, "wedge", "turret_bombs");
    expect(entry.projectileCount).toBe(5);
    expect(entry.projectileDelay).toBe(1);
    expect(entry.fireDelay).toBe(64);
  });

  it("не меняет оружие, если базовый интервал длиннее цикла энергии", () => {
    const entry = weapon(units, "trident", "turret_2");
    expect(entry.projectileCount).toBe(1);
    expect(entry.fireDelay).toBe(12);
  });

  it("не считает цикл для одноразовых орудий", () => {
    expect(weapon(buildings, "d-lfzr", "turret_2").fireDelay).toBe(1);
    expect(weapon(units, "dronpe", "turret_1").fireDelay).toBe(1);
  });

  it("применяет цикл к орудиям зданий", () => {
    expect(weapon(buildings, "sam", "turret_1").projectileCount).toBe(3);
    expect(weapon(buildings, "sam", "turret_1").fireDelay).toBeCloseTo(2.5, 4);
  });

  it("без energyNeedsToRechargeToFull стреляет непрерывно", () => {
    const entry = weapon(buildings, "aorbpe", "turret_233");
    expect(entry.projectileCount).toBe(1);
    expect(entry.fireDelay).toBeCloseTo(16.6667, 4);
    expect(weapon(units, "wedge", "turret_2").fireDelay).toBe(10);
  });
});
