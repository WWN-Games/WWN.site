import { describe, expect, it } from "vitest";

import {
  expectedWeaponEnglishName,
  normalizeArmourIgnoreAmount,
  normalizeArmourValue,
  normalizeWeaponName,
} from "../../src/lib/weapon-fields";

describe("weapon fields", () => {
  it("нормализует служебную бронебойность около 10000", () => {
    expect(normalizeArmourIgnoreAmount(undefined)).toBeUndefined();
    expect(normalizeArmourIgnoreAmount(9980)).toBe(0);
    expect(normalizeArmourIgnoreAmount(9995)).toBe(0);
    expect(normalizeArmourIgnoreAmount(10000)).toBe(0);
    expect(normalizeArmourIgnoreAmount(100)).toBe(100);
    expect(normalizeArmourIgnoreAmount(100000)).toBe(100000);
    expect(normalizeArmourIgnoreAmount(-5)).toBe(0);
  });

  it("нормализует служебную броню около 10000", () => {
    expect(normalizeArmourValue(undefined)).toBeUndefined();
    expect(normalizeArmourValue(9980)).toBe(0);
    expect(normalizeArmourValue(10000)).toBe(0);
    expect(normalizeArmourValue(10010)).toBe(10);
    expect(normalizeArmourValue(20)).toBe(20);
    expect(normalizeArmourValue(20000)).toBe(20000);
    expect(normalizeArmourValue(-10)).toBe(0);
  });

  it("согласует английские названия оружия с русскими", () => {
    expect(expectedWeaponEnglishName("Артиллерия")).toBe("Artillery");
    expect(expectedWeaponEnglishName("Орудие 14")).toBe("Weapon 14");
    expect(expectedWeaponEnglishName("Нестандартное орудие")).toBeUndefined();
    expect(
      normalizeWeaponName({ ru: "Артиллерийская дальнобойная гаубица", en: "Artillery" }),
    ).toEqual({
      ru: "Артиллерийская дальнобойная гаубица",
      en: "Long-range artillery howitzer",
    });
  });
});
