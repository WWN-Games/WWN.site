import { describe, expect, it } from "vitest";

import { gallerySchema } from "../../src/lib/schemas";

describe("gallerySchema", () => {
  it("позволяет скриншот без подписи", () => {
    const item = gallerySchema.parse({
      id: "space-battle",
      image: "assets/img/gallery/space-battle.avif",
    });
    expect(item.caption).toEqual({ ru: "", en: "" });
    expect(item.order).toBe(0);
    expect(item.wide).toBe(false);
  });

  it("заполняет EN из RU и нормализует пробелы", () => {
    const item = gallerySchema.parse({
      id: "space-battle",
      image: "assets/img/gallery/space-battle.avif",
      caption: { ru: "  Космический бой  " },
    });
    expect(item.caption).toEqual({ ru: "Космический бой", en: "Космический бой" });
  });
});
