import { expect, test } from "@playwright/test";

test.describe("Туториалы", () => {
  test("RU-хаб и статья открываются отдельно от вики", async ({ page }) => {
    await page.goto("tutorials/");
    await expect(page.locator("h1")).toContainText("Туториалы");
    await expect(page.locator(".tutorial-card")).toHaveCount(7);
    await expect(page.locator('#mainNav a[href$="/tutorials/"]')).toHaveClass(/is-active/);

    await page.goto("tutorials/bug/");
    await expect(page.locator("article.article h1")).toContainText("Жучок");
    await expect(page.locator("#crumbs")).toContainText("Туториалы");
    await expect(page.locator(".article__pager")).toBeVisible();
    await expect(page.locator(".article__related")).toHaveCount(0);
  });

  test("EN-туториалы доступны на /en/", async ({ page }) => {
    await page.goto("en/tutorials/");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.locator("h1")).toContainText("Tutorials");

    await page.goto("en/tutorials/stun/");
    await expect(page.locator("article.article h1")).toHaveText("Stun");
  });

  test("видео туториала отдаётся по абсолютному URL", async ({ page, request }) => {
    await page.goto("tutorials/spatial-rift/");
    const video = page.locator("video").first();
    await expect(video).toHaveAttribute("src", /\/WWN\.site\/video\/spatial-rift\.mp4$/);
    const response = await request.get("video/spatial-rift.mp4");
    expect(response.status()).toBe(200);
  });
});
