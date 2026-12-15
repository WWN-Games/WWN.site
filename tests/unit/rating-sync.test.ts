import { describe, expect, it } from "vitest";

import { buildRatings, type GvizPayload } from "../../scripts/sync-rating.ts";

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
});
