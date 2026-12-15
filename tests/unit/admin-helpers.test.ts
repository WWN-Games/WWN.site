import { describe, expect, it } from "vitest";

import { stripTagFromCard } from "../../admin/server/collections";
import { deleteJsonItem, updateJsonItem } from "../../admin/server/json-edit";
import { addMonthsIso, isRealDate } from "../../admin/shared/date";
import type { Card } from "../../admin/shared/types";

describe("admin date helpers", () => {
  it("не переполняет конец месяца", () => {
    expect(addMonthsIso("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonthsIso("2024-01-31", 1)).toBe("2024-02-29");
    expect(addMonthsIso("2026-03-31", -1)).toBe("2026-02-28");
  });

  it("проверяет реальность даты", () => {
    expect(isRealDate("2026-02-28")).toBe(true);
    expect(isRealDate("2026-02-30")).toBe(false);
  });
});

describe("точечное редактирование JSON", () => {
  const raw = `{
  "units": [
    { "id": "a", "hp": 10 },
    { "id": "b", "hp": 20 }
  ]
}
`;

  it("заменяет запись и сохраняет остальные", () => {
    const next = updateJsonItem(raw, "units", { id: "a", hp: 30 });
    const parsed = JSON.parse(next) as { units: { id: string; hp: number }[] };
    expect(parsed.units).toEqual([
      { id: "a", hp: 30 },
      { id: "b", hp: 20 },
    ]);
  });

  it("добавляет запись в конец массива", () => {
    const next = updateJsonItem(raw, "units", { id: "c", hp: 30 });
    const parsed = JSON.parse(next) as { units: { id: string }[] };
    expect(parsed.units.map((item) => item.id)).toEqual(["a", "b", "c"]);
  });

  it("удаляет запись", () => {
    const next = deleteJsonItem(raw, "units", "a");
    const parsed = JSON.parse(next) as { units: { id: string }[] };
    expect(parsed.units.map((item) => item.id)).toEqual(["b"]);
  });
});

describe("удаление тега из карточки", () => {
  const card = {
    id: "unit",
    tags: ["T1", "splash"],
    weapons: [
      {
        name: { ru: "" },
        count: 1,
        projectileCount: 1,
        projectileDelay: 0,
        damage: 1,
        fireDelay: 1,
        mainDps: false,
        tags: ["splash", "front"],
      },
    ],
    builder: { buildRange: 0, repairSpeed: 0, buildSpeed: 0, healTags: ["splash"] },
    transports: [{ name: { ru: "" }, seats: 1, cargoTags: ["splash"], unload: [] }],
  } as unknown as Card;

  it("убирает тег из тегов карточки, оружия, строителя и транспорта", () => {
    const next = stripTagFromCard(card, "splash");
    expect(next?.tags).toEqual(["T1"]);
    expect(next?.weapons?.[0]?.tags).toEqual(["front"]);
    expect(next?.builder?.healTags).toEqual([]);
    expect(next?.transports?.[0]?.cargoTags).toEqual([]);
  });

  it("не меняет карточку без этого тега", () => {
    expect(stripTagFromCard(card, "unknown")).toBeNull();
  });

  it("не падает, если у оружия не указан массив tags", () => {
    const cardWithoutWeaponTags = {
      ...card,
      weapons: [
        {
          name: { ru: "" },
          count: 1,
          damage: 1,
          fireDelay: 1,
          mainDps: false,
        },
      ],
    } as unknown as Card;
    const next = stripTagFromCard(cardWithoutWeaponTags, "splash");
    expect(next?.tags).toEqual(["T1"]);
    expect(next?.weapons?.[0]?.tags).toEqual([]);
  });
});
