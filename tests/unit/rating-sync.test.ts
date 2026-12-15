import { describe, expect, it } from "vitest";

import {
  buildRatings,
  type GvizPayload,
  parseGvizPayload,
  validateRatings,
} from "../../scripts/sync-rating.ts";

function player(id: string, nickname = id): Record<string, unknown> {
  return { id, nickname, rating: 100 };
}

describe("rating sync", () => {
  it("разбирает игроков и все параметры из таблицы", () => {
    const payload: GvizPayload = {
      table: {
        cols: [
          { label: "Инструкция Ник" },
          { label: "Рейтинг" },
          { label: "Победы" },
          { label: "Поражения" },
          { label: "Игр" },
          { label: "Win-rate" },
          { label: "Потери всего ($)" },
          { label: "Потери юнитов всего" },
          { label: "Место" },
        ],
        rows: [
          {
            c: [
              { v: "Player One" },
              { v: 100 },
              { v: 5 },
              { v: 2 },
              { v: 7 },
              { v: "71.4%" },
              { v: "1 234,5 $" },
              { v: "42" },
              { v: 1 },
            ],
          },
          {
            c: [
              { v: "Player One" },
              { v: 90 },
              { v: 0 },
              { v: 0 },
              { v: 0 },
              null,
              null,
              null,
              { v: 2 },
            ],
          },
          { c: [{ v: " " }] },
        ],
      },
    };

    expect(buildRatings(payload)).toEqual([
      {
        id: "player-one",
        nickname: "Player One",
        rating: 100,
        wins: 5,
        losses: 2,
        games: 7,
        winRate: 71.4,
        lossesTotalCost: 1234.5,
        lossesTotalUnits: 42,
        place: 1,
      },
      {
        id: "player-one-2",
        nickname: "Player One",
        rating: 90,
        wins: 0,
        losses: 0,
        games: 0,
        place: 2,
      },
    ]);
  });

  it("сохраняет существующие id и читает числовые проценты с форматом", () => {
    const payload: GvizPayload = {
      table: {
        cols: [{ label: "Ник" }, { label: "Рейтинг" }, { label: "Win-rate" }],
        rows: [
          {
            c: [{ v: "Player One" }, { v: 100 }, { v: 0.714, f: "71.4%" }],
          },
          {
            c: [{ v: "New Player" }, { v: 50 }, null],
          },
        ],
      },
    };

    expect(buildRatings(payload, [{ id: "legacy-player", nickname: "Player One" }])).toEqual([
      {
        id: "legacy-player",
        nickname: "Player One",
        rating: 100,
        winRate: 71.4,
      },
      {
        id: "new-player",
        nickname: "New Player",
        rating: 50,
      },
    ]);
  });

  it("не даёт новому игроку занять id существующего игрока", () => {
    const payload: GvizPayload = {
      table: {
        cols: [{ label: "Ник" }, { label: "Рейтинг" }],
        rows: [{ c: [{ v: "New Player" }, { v: 50 }] }, { c: [{ v: "Old Player" }, { v: 100 }] }],
      },
    };

    expect(buildRatings(payload, [{ id: "new-player", nickname: "Old Player" }])).toEqual([
      { id: "new-player-2", nickname: "New Player", rating: 50 },
      { id: "new-player", nickname: "Old Player", rating: 100 },
    ]);
  });

  it("отклоняет таблицу без обязательных колонок", () => {
    const payload: GvizPayload = {
      table: {
        cols: [{ label: "Ник" }, { label: "Победы" }],
        rows: [{ c: [{ v: "Player One" }, { v: 1 }] }],
      },
    };

    expect(() => buildRatings(payload)).toThrow(/не найдены обязательные колонки: Рейтинг/);
  });

  it("читает английские заголовки текущей таблицы", () => {
    const payload: GvizPayload = {
      table: {
        cols: [
          { label: "Player table ... Nickname" },
          { label: "Rating" },
          { label: "Wins" },
          { label: "Losses" },
          { label: "Games" },
          { label: "Win-rate" },
          { label: "Rank" },
        ],
        rows: [
          {
            c: [
              { v: "GERC0G" },
              { v: 1131 },
              { v: 1 },
              { v: 1 },
              { v: 2 },
              { v: 0.5, f: "50,0%" },
              { v: 1 },
            ],
          },
        ],
      },
    };

    expect(buildRatings(payload)).toEqual([
      {
        id: "gerc0g",
        nickname: "GERC0G",
        rating: 1131,
        wins: 1,
        losses: 1,
        games: 2,
        winRate: 50,
        place: 1,
      },
    ]);
  });

  it("разбирает ответ gviz и отклоняет некорректный формат", () => {
    const raw =
      '/*O_o*/\ngoogle.visualization.Query.setResponse({"table":{"cols":[{"label":"Ник"}],"rows":[]}});';
    expect(parseGvizPayload(raw).table.cols).toEqual([{ label: "Ник" }]);
    expect(() => parseGvizPayload("не json")).toThrow(/Не удалось разобрать/);
    expect(() => parseGvizPayload('{"table":{"cols":[]}}')).toThrow(/неожиданный формат таблицы/);
  });
});

describe("rating validation", () => {
  it("не принимает пустой список игроков", () => {
    expect(() => validateRatings([])).toThrow(/не вернул ни одного игрока/);
  });

  it("проверяет записи по схеме рейтинга", () => {
    expect(() =>
      validateRatings([{ id: "player", nickname: "Player", rating: 100, winRate: 150 }]),
    ).toThrow(/Некорректная запись рейтинга/);
  });

  it("защищает от резкого сокращения списка игроков", () => {
    const existing = [player("a"), player("b"), player("c"), player("d")];
    expect(() => validateRatings([player("a")], { existingRatings: existing })).toThrow(
      /Количество игроков резко уменьшилось/,
    );
    expect(() =>
      validateRatings([player("a"), player("b")], { existingRatings: existing }),
    ).not.toThrow();
  });

  it("не удаляет командиров, на которых ссылаются подвиги", () => {
    expect(() => validateRatings([player("a")], { protectedIds: ["commander-id"] })).toThrow(
      /отсутствуют командиры из feats\.json: commander-id/,
    );
    expect(() =>
      validateRatings([player("a"), player("commander-id")], { protectedIds: ["commander-id"] }),
    ).not.toThrow();
  });
});
