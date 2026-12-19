import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { parse } from "yaml";
import { accessible, fits } from "./helpers";

const paste =
  "Test loaves\nCategory: Bread\nIngredients\nDough:\n500g flour\nSALT??\n1 ½ cups water\nDirections\n1. Mix.\n2. Rest for 1 hour.\n3. Bake at 350°F for 9–11 minutes.";
test("review, resolve, reorder and export without an upload", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("import/");
  await fits(page);
  await accessible(page);
  await page.evaluate(() => document.fonts.ready);
  const sent: string[] = [];
  page.on("request", (request) => sent.push(request.url()));
  await page.locator("#original").fill(paste);
  await page.getByRole("button", { name: "Review recipe" }).click();
  await expect(page.locator("h1")).toHaveText("Check these lines");
  await page.locator("#resolve select").selectOption("ingredient");
  await page.getByRole("button", { name: "Continue to review" }).click();
  await expect(page.getByLabel("Ingredient 2 as written")).toHaveValue(
    "SALT??",
  );
  await page.getByLabel("Ingredient 2 as written").fill("½ tsp salt");
  await page.getByRole("button", { name: "Move step 2 up" }).click();
  await expect(page.getByLabel("Step 1", { exact: true })).toHaveValue(
    "Rest for 1 hour.",
  );
  await page.getByRole("button", { name: "Move step 1 down" }).click();
  await page
    .getByLabel("Recipe name")
    .fill("Test loaves <script>alert(1)</script>");
  await fits(page);
  await page.getByRole("button", { name: "Preview recipe" }).click();
  await expect(page.locator("#preview .ingredients li")).toHaveText([
    "500g flour",
    "½ tsp salt",
    "1 ½ cups water",
  ]);
  await expect(page.locator("#preview script")).toHaveCount(0);
  await expect(page.locator("#preview h2").first()).toContainText("<script>");
  await fits(page);
  expect(sent).toEqual([]);
  expect(
    await page.evaluate(() => [localStorage.length, sessionStorage.length]),
  ).toEqual([0, 0]);
  const yaml = await page.getByLabel("Recipe YAML").inputValue();
  const recipe = parse(yaml);
  expect(recipe.ingredients[0].items[1]).toMatchObject({
    quantity: 0.5,
    name: "salt",
  });
  expect(recipe.instructions[2]).toEqual({
    text: "Bake at 350°F for 9–11 minutes.",
    temperature: { value: 350, unit: "F" },
  });
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download YAML" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe(recipe.id + ".yaml");
  expect(readFileSync(await file.path(), "utf8")).toBe(yaml);
  expect(errors).toEqual([]);
});

test("edit the published file, preserve the ID and every unchanged value", async ({
  page,
}) => {
  const rows = JSON.parse(readFileSync("dist/recipe-index.json", "utf-8"));
  test.skip(!rows.length, "Empty cookbook");
  const id = rows[0].id;
  const state = JSON.parse(
    readFileSync("dist/recipes/" + id + "/recipe.json", "utf-8"),
  );
  await page.goto("import/?edit=" + id);
  await expect(page.getByLabel("Recipe ID")).not.toBeEditable();
  await fits(page);
  await accessible(page);
  await page.getByLabel("Recipe name").fill("New name");
  await page.getByRole("button", { name: "Preview recipe" }).click();
  const output = parse(await page.getByLabel("Recipe YAML").inputValue());
  expect(output).toEqual({ ...state.recipe, name: "New name" });
  const body = await page.getByLabel("Issue body").inputValue();
  expect(JSON.parse(body.split("\n")[2])).toMatchObject({
    operation: "update",
    base_revision: state.revision,
    recipe: output,
  });
  await accessible(page);
  await page.getByRole("button", { name: "Back to review" }).click();
  await expect(page.getByLabel("Recipe name")).toHaveValue("New name");
});

test("untrusted input is inert, missing data blocks publication but can be a draft", async ({
  page,
}) => {
  await page.goto("import/");
  await page
    .locator("#original")
    .fill("schema_version: 1\nname: !!str test\nstatus: draft");
  await page.locator("#parse").click();
  await expect(page.getByRole("alert")).toContainText("YAML tags");
  await page.locator("#blank").click();
  await page.getByLabel("Recipe name").fill("Unfinished");
  await page.getByRole("button", { name: "Preview recipe" }).click();
  await expect(page.getByRole("alert")).toBeVisible();
  await page.getByLabel("After merge").selectOption("draft");
  await page.getByRole("button", { name: "Preview recipe" }).click();
  await expect(page.locator("#preview")).toBeVisible();
  await expect(page.getByLabel("Recipe YAML")).toHaveValue(/status: "draft"/);
});

test("GitHub handoff is opt-in and has a copy fallback", async ({ page }) => {
  await page.goto("import/");
  const outbound: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("github.com")) outbound.push(request.url());
  });
  await page
    .locator("#original")
    .fill("Bread\nIngredients\n500g flour\nDirections\n1. Mix.");
  await page.locator("#parse").click();
  await page.getByRole("button", { name: "Preview recipe" }).click();
  const link = page.getByRole("link", { name: "Open prefilled issue" });
  const url = new URL((await link.getAttribute("href"))!);
  expect(url.origin + url.pathname).toBe(
    "https://github.com/rmcleod8/doughpamine/issues/new",
  );
  expect(url.searchParams.get("body")).not.toContain("original_text");
  await page.getByRole("checkbox", { name: /Include the original/ }).check();
  expect(await page.getByLabel("Issue body").inputValue()).toContain(
    '"approve_original":true',
  );
  await expect(
    page.getByRole("link", { name: "Open blank issue" }),
  ).toBeVisible();
  expect(outbound).toEqual([]);
});
