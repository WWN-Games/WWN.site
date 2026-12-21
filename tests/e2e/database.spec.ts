import { readFileSync } from "node:fs";
import path from "node:path";

import { expect, test } from "@playwright/test";

const unitsCount = (
  JSON.parse(readFileSync(path.resolve("src/data/units.json"), "utf8")) as { units: unknown[] }
).units.length;

test.describe("База данных", () => {
  test("вкладки, фильтры и поиск", async ({ page }) => {
    await page.goto("database/");
    await expect(page.locator("#databaseTabs")).toBeVisible();

    await page.locator('#databaseTabs [data-tab="units"]').click();
    const cards = page.locator("#databaseGrid-units [data-card-id]");
    await expect(cards.first()).toBeVisible();
    const total = await cards.count();
    expect(total).toBe(unitsCount);

    await page.getByRole("searchbox").fill("Акула");
    await expect
      .poll(async () =>
        cards.evaluateAll((els) => els.filter((el) => !el.hasAttribute("hidden")).length),
      )
      .toBeLessThan(total);
  });

  test("deep-link на вкладку строений", async ({ page }) => {
    await page.goto("database/#buildings");
    await expect(page.locator('#databaseTabs [data-tab="buildings"]')).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(page.locator("#databaseGrid-buildings [data-card-id]").first()).toBeVisible();
  });

  test("EN-версия", async ({ page }) => {
    await page.goto("en/database/");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.locator("#databaseTabs")).toBeVisible();
  });

  test("вкладка «Разное» доступна", async ({ page }) => {
    await page.goto("database/#misc");
    await expect(page.locator('#databaseTabs [data-tab="misc"]')).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(page.locator("#databaseGrid-misc")).toBeVisible();
  });

  test("порядок фракций: Фензем, Протон, затем остальные", async ({ page }) => {
    await page.goto("database/");
    const ids = await page
      .locator("#databaseGrid-factions [data-card-id]")
      .evaluateAll((els) => els.map((el) => el.getAttribute("data-card-id")));
    expect(ids).toEqual(["fenearth", "proton", "darkmarket", "bioforms", "aborigines", "neutrals"]);

    await page.locator('#databaseTabs [data-tab="units"]').click();
    const options = await page
      .locator(".database-explorer select")
      .first()
      .locator("option")
      .evaluateAll((els) => els.map((el) => el.getAttribute("value")));
    expect(options).toEqual([
      "all",
      "fenearth",
      "proton",
      "darkmarket",
      "bioforms",
      "aborigines",
      "neutrals",
    ]);
  });

  test("тег-панель открывается у кнопки, без прыжка из угла", async ({ page }) => {
    await page.goto("database/");
    await page.locator('#databaseTabs [data-tab="units"]').click();
    const button = page.locator('button[popovertarget="databaseTagPanel"]');
    await button.click();
    const panel = page.locator("#databaseTagPanel");
    await expect(panel).toBeVisible();
    const [panelBox, buttonBox] = await Promise.all([panel.boundingBox(), button.boundingBox()]);
    expect(panelBox).not.toBeNull();
    expect(buttonBox).not.toBeNull();
    expect(panelBox?.x ?? 0).toBeGreaterThan(0);
    expect(panelBox?.y ?? 0).toBeGreaterThan(0);
    expect(Math.abs((panelBox?.x ?? 0) - (buttonBox?.x ?? 0))).toBeLessThan(80);
  });

  test("поиск по токенам не зависит от порядка слов", async ({ page }) => {
    await page.goto("database/#units");
    const cards = page.locator("#databaseGrid-units [data-card-id]");
    await page.getByRole("searchbox").fill("пво лодка");
    await expect
      .poll(async () =>
        cards.evaluateAll((els) => els.filter((el) => !el.hasAttribute("hidden")).length),
      )
      .toBe(1);
    await expect(page.locator("#databaseGrid-units [data-card-id]:not([hidden])")).toHaveAttribute(
      "data-card-id",
      "ahaosa",
    );
  });

  test("очистка поиска отменяет отложенный запрос", async ({ page }) => {
    await page.goto("database/#units");
    await page.waitForFunction(() => document.documentElement.dataset.dbEnhanced === "true");
    const search = page.getByRole("searchbox");
    await search.fill("акула");
    await page.getByRole("button", { name: "Очистить поиск" }).click();
    await page.waitForTimeout(250);
    await expect(page.locator("#databaseGrid-units [data-card-id]:not([hidden])")).toHaveCount(
      unitsCount,
    );
  });

  test("теги: режимы И и ИЛИ, предпросмотр и переключение", async ({ page }) => {
    await page.goto("database/#units");
    await page.locator('button[popovertarget="databaseTagPanel"]').click();
    const panel = page.locator("#databaseTagPanel");
    await panel.locator(".tag-chip").filter({ hasText: "T1" }).first().click();
    await panel.locator(".tag-chip").filter({ hasText: "T2" }).first().click();

    await expect(panel.locator(".tag-panel__preview")).toContainText(": 0");
    await expect(panel.locator(".tag-panel__warning")).toBeVisible();

    const orButton = panel.getByRole("button", { name: "ИЛИ", exact: true });
    await orButton.click();
    await expect(orButton).toHaveAttribute("aria-pressed", "true");
    await expect(panel.locator(".tag-panel__preview")).not.toContainText(": 0");
    await panel.getByRole("button", { name: /Применить/ }).click();

    await expect(page.locator(".database-active__mode")).toHaveText("ИЛИ");
    const visible = page.locator("#databaseGrid-units [data-card-id]:not([hidden])");
    expect(await visible.count()).toBeGreaterThan(0);

    await page.locator(".database-active__mode").click();
    await expect(page.locator(".database-active__mode")).toHaveText("И");
    await expect(visible).toHaveCount(0);
    await expect(page.locator("#databaseGrid-units [data-empty]")).toBeVisible();
  });

  test("выбор карточек, tray и сравнение с сохранением URL", async ({ page }) => {
    await page.goto("database/#units");
    const first = page.locator('[data-compare-id="ahaosa"]');
    await expect(first).toBeVisible();
    await first.click();
    await page.locator('[data-compare-id="akula"]').click();

    const tray = page.locator(".compare-tray");
    await expect(tray).toBeVisible();
    await expect(tray.locator(".compare-tray__count")).toHaveText("Выбрано: 2 из 4");
    await expect(page.locator(".unit-card.is-compared")).toHaveCount(2);

    await page.getByRole("button", { name: /Сравнить \(2\)/ }).click();
    const dialog = page.locator(".compare-dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.locator(".compare-table tbody tr")).not.toHaveCount(0);
    await expect(dialog.locator(".compare-table td.is-best").first()).toBeVisible();

    const url = new URL(page.url());
    expect(url.searchParams.get("compare")).toBe("units:ahaosa,akula");
    expect(url.hash).toBe("#units");

    await page.reload();
    await expect(page.locator(".compare-dialog")).toBeVisible();
    await expect(page.locator('#databaseTabs [data-tab="units"]')).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  test("лимит сравнения и удаление карточек", async ({ page }) => {
    await page.goto("database/#units");
    const buttons = page.locator("[data-compare-id]");
    for (let index = 0; index < 5; index += 1) await buttons.nth(index).click();
    await expect(page.locator(".compare-tray__count")).toHaveText("Выбрано: 4 из 4");
    await expect(page.locator(".database-explorer__notice")).toContainText("не более 4");

    await page.getByRole("button", { name: /Сравнить \(4\)/ }).click();
    await page.locator(".compare-cardhead__remove").first().click();
    await expect(page.locator(".compare-dialog")).toBeVisible();
    await page.locator(".compare-cardhead__remove").first().click();
    await page.locator(".compare-cardhead__remove").first().click();
    await expect(page.locator(".compare-dialog")).not.toBeVisible();
    await expect(page.locator(".compare-tray__count")).toHaveText("Выбрано: 1 из 4");
  });

  test("первое открытие после перехода с главной не уводит на главную", async ({ page }) => {
    await page.goto("./");
    await page.getByRole("link", { name: "БАЗА ДАННЫХ" }).first().click();
    await page.locator('#databaseTabs [data-tab="units"]').click();
    await page.locator('[data-detail-id="ahaosa"]').click();
    await expect(page.locator(".detail-dialog")).toBeVisible();
    expect(new URL(page.url()).pathname).toContain("/database/");

    await page.keyboard.press("Escape");
    await page.locator('[data-compare-id="ahaosa"]').click();
    await page.locator('[data-compare-id="akula"]').click();
    await page.getByRole("button", { name: /Сравнить \(2\)/ }).click();
    await expect(page.locator(".compare-dialog")).toBeVisible();
    expect(new URL(page.url()).pathname).toContain("/database/");
  });

  test("полная карточка открывается, ссылка сохраняется в URL", async ({ page }) => {
    await page.goto("database/#units");
    await page.locator('[data-detail-id="ahaosa"]').click();
    const dialog = page.locator(".detail-dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.locator("h2")).toContainText("Лодка ПВО");
    await expect(dialog.locator(".weapon-table")).toBeVisible();
    const url = new URL(page.url());
    expect(url.searchParams.get("card")).toBe("units:ahaosa");
    await dialog.getByRole("button", { name: "Закрыть карточку" }).first().click();
    await expect(dialog).not.toBeVisible();
    expect(new URL(page.url()).searchParams.get("card")).toBeNull();
  });

  test("сравнение адаптировано под узкий экран", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("database/#units");
    await page.locator('[data-compare-id="ahaosa"]').click();
    await page.locator('[data-compare-id="akula"]').click();
    await page.getByRole("button", { name: /Сравнить \(2\)/ }).click();
    await expect(page.locator(".compare-dialog")).toBeVisible();
    await expect(page.locator(".compare-table-wrap")).toBeVisible();
    await expect(page.locator(".compare-dialog__close")).toBeVisible();
  });

  test("смена вкладок не пересобирает статическую сетку", async ({ page }) => {
    await page.goto("database/#units");
    await page.waitForFunction(() => document.documentElement.dataset.dbEnhanced === "true");
    await expect(page.locator("#databaseGrid-units [data-card-id]").first()).toBeVisible();

    const mutations = await page.evaluate(async () => {
      const grid = document.querySelector("#databaseGrid-units");
      if (!grid) return ["no-grid"];
      const records: string[] = [];
      const observer = new MutationObserver((list) => {
        for (const mutation of list) {
          if (mutation.target !== grid) records.push(mutation.type);
        }
      });
      observer.observe(grid, { subtree: true, childList: true, attributes: true });
      const nextFrame = () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        );
      (document.querySelector('#databaseTabs [data-tab="buildings"]') as HTMLButtonElement).click();
      await nextFrame();
      (document.querySelector('#databaseTabs [data-tab="units"]') as HTMLButtonElement).click();
      await nextFrame();
      observer.disconnect();
      return records;
    });
    expect(mutations).toEqual([]);
  });

  test("фильтр пересчитывает полосы видимой выборки и восстанавливает их", async ({ page }) => {
    await page.goto("database/#units");
    const cards = page.locator("#databaseGrid-units [data-card-id]");
    await expect(cards.first()).toBeVisible();
    const readBars = () =>
      page
        .locator('#databaseGrid-units [data-card-id="akula"] .statbar')
        .evaluateAll((bars) =>
          bars.map((bar) => [
            bar.getAttribute("data-stat"),
            (bar as HTMLElement).style.getPropertyValue("--w"),
          ]),
        );
    const before = await readBars();
    await page.getByRole("searchbox").fill("акула");
    await expect(page.locator("#databaseGrid-units [data-card-id]:not([hidden])")).toHaveCount(1);
    const filtered = await readBars();
    expect(filtered.some(([, width]) => width === "100%")).toBe(true);
    expect(filtered).not.toEqual(before);

    await page.getByRole("button", { name: "Очистить поиск" }).click();
    await expect(page.locator("#databaseGrid-units [data-card-id]:not([hidden])")).toHaveCount(
      unitsCount,
    );
    await expect.poll(readBars).toEqual(before);
  });

  test("смена языка сохраняет выбранное сравнение", async ({ page }) => {
    await page.goto("database/#units");
    await page.locator('[data-compare-id="ahaosa"]').click();
    await page.locator('[data-compare-id="akula"]').click();
    await page.locator(".header .lang__trigger").click();
    await page.locator('.header .lang a[data-lang="en"]').click();
    await expect(page).toHaveURL(/\/en\/database\/\?compare=units%3Aahaosa%2Cakula#units/);
    await expect(page.locator(".compare-dialog")).toBeVisible();
    await expect(page.locator(".compare-tray__count")).toHaveText("Selected: 2 of 4");
  });
});
