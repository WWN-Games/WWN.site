import { describe, expect, it } from "vitest";

import { nextOrder } from "../../admin/shared/order.ts";
import { extractYouTubeId, parseYouTubeDate } from "../../admin/shared/youtube.ts";

describe("YouTube helpers", () => {
  it("достаёт id из ссылок и принимает сам id", () => {
    expect(extractYouTubeId("DvPmClY3rGM")).toBe("DvPmClY3rGM");
    expect(extractYouTubeId("https://www.youtube.com/watch?v=DvPmClY3rGM&t=10")).toBe(
      "DvPmClY3rGM",
    );
    expect(extractYouTubeId("youtu.be/DvPmClY3rGM")).toBe("DvPmClY3rGM");
    expect(extractYouTubeId("https://youtube.com/shorts/DvPmClY3rGM")).toBe("DvPmClY3rGM");
    expect(extractYouTubeId("https://music.youtube.com/watch?v=DvPmClY3rGM")).toBe("DvPmClY3rGM");
    expect(extractYouTubeId("https://example.com/watch?v=DvPmClY3rGM")).toBeNull();
    expect(extractYouTubeId("не ссылка")).toBeNull();
    expect(extractYouTubeId("")).toBeNull();
  });

  it("находит дату публикации в HTML YouTube", () => {
    expect(parseYouTubeDate('..."dateText":{"simpleText":"Dec 12, 2026"}...')).toBe("2026-12-12");
    expect(parseYouTubeDate('<meta itemprop="datePublished" content="2026-12-19T10:00:00Z">')).toBe(
      "2026-12-19",
    );
    expect(parseYouTubeDate("<html>no date</html>")).toBeUndefined();
  });
});

describe("auto order", () => {
  it("возвращает следующий номер после максимального", () => {
    expect(nextOrder([])).toBe(1);
    expect(nextOrder([{ order: 1 }, { order: 4 }, { order: 2 }])).toBe(5);
    expect(nextOrder([{}, { order: 3 }])).toBe(4);
  });
});
