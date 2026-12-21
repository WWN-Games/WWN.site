import { describe, expect, it } from "vitest";

import {
  availableWeaponTags,
  barPercent,
  computeStatScale,
  filteredMainWeaponDps,
  filteredMainWeaponDpsSummary,
  filteredWeaponDps,
  filteredWeaponDpsSummary,
  type StatValueSource,
  toggleTag,
  type WeaponLike,
  weaponDps,
} from "../../src/lib/card-stats";

function source(overrides: Partial<StatValueSource> = {}): StatValueSource {
  return {
    hp: 100,
    shield: 0,
    armor: 0,
    vision: 0,
    mainDps: 0,
    speed: 0,
    range: 0,
    ...overrides,
  };
}

describe("stat bars", () => {
  it("строит линейную шкалу по максимуму выборки", () => {
    const scale = computeStatScale([
      source({ hp: 100, shield: 20, speed: 1 }),
      source({ hp: 300, shield: 40, speed: 3 }),
    ]);

    expect(scale.hp).toEqual({ max: 300, median: 200 });
    expect(scale.shield).toEqual({ max: 300, median: 30 });
    expect(scale.speed).toEqual({ max: 3, median: 2 });
    expect(scale.range).toBeNull();
  });

  it("делит максимум HP и щита по большему значению", () => {
    const hpBigger = computeStatScale([
      source({ hp: 1000, shield: 100 }),
      source({ hp: 800, shield: 400 }),
    ]);
    expect(hpBigger.hp?.max).toBe(1000);
    expect(hpBigger.shield?.max).toBe(1000);

    const shieldBigger = computeStatScale([
      source({ hp: 200, shield: 1200 }),
      source({ hp: 1000, shield: 900 }),
    ]);
    expect(shieldBigger.hp?.max).toBe(1200);
    expect(shieldBigger.shield?.max).toBe(1200);
  });

  it("считает шкалу радиуса обзора", () => {
    const scale = computeStatScale([source({ vision: 5 }), source({ vision: 10 })]);
    expect(scale.vision).toEqual({ max: 10, median: 7.5 });
  });

  it("оставляет DPS, броню и обзор видимыми даже при нулях", () => {
    const scale = computeStatScale([source()]);
    expect(scale.armor).toEqual({ max: 0, median: 0 });
    expect(scale.dps).toEqual({ max: 0, median: 0 });
    expect(scale.vision).toEqual({ max: 0, median: 0 });
    expect(scale.hp).toEqual({ max: 100, median: 100 });
  });

  it("считает процент линейно и обрезает выше максимума", () => {
    expect(barPercent(100, 100)).toBe(100);
    expect(barPercent(50, 100)).toBe(50);
    expect(barPercent(25, 100)).toBe(25);
    expect(barPercent(150, 100)).toBe(100);
    expect(barPercent(1, 3)).toBe(33.33);
    expect(barPercent(0, 100)).toBe(0);
    expect(barPercent(50, 0)).toBe(0);
  });
});

describe("weapon tags", () => {
  const tags = [
    { id: "long", group: "weapon", name: { ru: "Дальнее", en: "Long" } },
    { id: "front", group: "sector", name: { ru: "Перед", en: "Front" } },
    { id: "tank", group: "class", name: { ru: "Танк", en: "Tank" } },
    { id: "splash", group: "weapon", name: { ru: "Сплеш", en: "Splash" } },
  ];

  it("оставляет только используемые теги оружия и секторов", () => {
    const options = availableWeaponTags(
      tags,
      [{ tags: ["front", "splash"] }, { tags: ["tank"] }],
      "ru",
    );
    expect(options).toEqual([
      { id: "splash", label: "Сплеш" },
      { id: "front", label: "Перед" },
    ]);
  });

  it("компактный индекс оружия совпадает с расчётом по полным данным", () => {
    const weapons: WeaponLike[] = [
      {
        count: 2,
        projectileCount: 2,
        damage: 5,
        areaDamage: 1,
        fireDelay: 2,
        mainDps: true,
        ignoreMaxDps: false,
        tags: ["long", "splash"],
      },
      { damage: 10, fireDelay: 1, mainDps: false, ignoreMaxDps: true, tags: ["front"] },
      { damage: 4, fireDelay: 1, tags: ["front", "splash"] },
    ];
    const summary = weapons.map((weapon) => ({
      tags: weapon.tags ?? [],
      dps: weaponDps(weapon),
      mainDps: weapon.mainDps ?? false,
      ignoreMaxDps: weapon.ignoreMaxDps ?? false,
    }));
    for (const tags of [[], ["splash"], ["front", "splash"], ["long", "front"]]) {
      for (const mode of ["all", "any"] as const) {
        expect(filteredWeaponDpsSummary(summary, tags, mode)).toBe(
          filteredWeaponDps(weapons, tags, mode),
        );
        expect(filteredMainWeaponDpsSummary(summary, tags, mode)).toBe(
          filteredMainWeaponDps(weapons, tags, mode),
        );
      }
    }
  });

  it("переключает тег, не меняя исходный массив", () => {
    const source = ["front"];
    expect(toggleTag(source, "splash")).toEqual(["front", "splash"]);
    expect(toggleTag(["front", "splash"], "front")).toEqual(["splash"]);
    expect(source).toEqual(["front"]);
  });
});
