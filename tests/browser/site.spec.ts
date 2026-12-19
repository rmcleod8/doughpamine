import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";

const rows = JSON.parse(readFileSync("dist/search-index.json", "utf8"));
const first =
  rows.find((r: { id: string }) => r.id === "sprinkle-cookies") || rows[0];

export async function accessible(page: Page) {
  const report = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(
    report.violations.map((v) => [v.id, v.nodes.map((n) => n.target)]),
  ).toEqual([]);
}
export async function fits(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(page.viewportSize()!.width);
}

test("local ingredient search, filtering and category navigation", async ({
  page,
}) => {
  test.skip(!first, "Empty cookbook");
  await page.goto("./");
  const input = page.getByRole("searchbox");
  await expect(input).toBeVisible();
  await accessible(page);
  await input.fill("zzzz-nothing-like-this-zzzz");
  await expect(page.locator(".recipe-card:visible")).toHaveCount(0);
  await page.getByRole("button", { name: "Clear search" }).click();
  await expect(page.locator(".recipe-card:visible")).toHaveCount(rows.length);
  const card = page.locator('[data-recipe="' + first.id + '"]');
  for (const query of [
    first.name,
    first.ingredients[0],
    first.tags[0],
    first.description,
  ].filter(Boolean)) {
    await input.fill(query);
    await expect(card).toBeVisible();
  }
  await card.locator(".eyebrow").click();
  await expect(page).toHaveURL(
    new RegExp("/categories/" + first.category + "/$"),
  );
  await card.getByRole("link", { name: first.name, exact: true }).click();
  await expect(page.locator("h1")).toHaveText(first.name);
  await accessible(page);
  await page.getByRole("link", { name: "Edit recipe" }).click();
  await expect(page).toHaveURL(new RegExp("/import/[?]edit=" + first.id + "$"));
});

test("recipe content works with JavaScript disabled", async ({
  browser,
  baseURL,
}) => {
  test.skip(!first, "Empty cookbook");
  const page = await browser.newPage({ javaScriptEnabled: false });
  await page.goto(new URL(first.url, baseURL).href);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(first.name);
  const data = JSON.parse(
    (await page.locator('script[type="application/ld+json"]').textContent())!,
  );
  await expect(page.locator(".ingredients li")).toHaveText(
    data.recipeIngredient,
  );
  await expect(page.locator(".steps .step-text")).toHaveText(
    data.recipeInstructions.map((s: { text: string }) => s.text),
  );
  await page.close();
});

test("compact phones, square screens, print and desktop", async ({ page }) => {
  for (const url of ["./", ...(first ? [first.url] : [])]) {
    await page.goto(url);
    for (const [width, height] of [
      [320, 568],
      [375, 718],
      [720, 720],
      [1280, 810],
    ]) {
      await page.setViewportSize({ width, height });
      await fits(page);
    }
  }
  if (first) {
    await page.emulateMedia({ media: "print" });
    await expect(page.locator(".masthead")).toBeHidden();
    await expect(page.locator(".instructions, .steps")).toBeVisible();
  }
});
