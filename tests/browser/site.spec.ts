import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { accessible, fits } from "./helpers";

const rows = JSON.parse(readFileSync("dist/search-index.json", "utf8"));
const first =
  rows.find((r: { id: string }) => r.id === "sprinkle-cookies") || rows[0];

test("local ingredient search, filtering and category navigation", async ({
  page,
}) => {
  test.skip(!first, "Empty cookbook");
  await page.goto("./");
  const input = page.getByRole("searchbox");
  await expect(input).toBeEnabled();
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

test("shopping list adds recipes, scales amounts, saves checks, and accepts manual items", async ({
  page,
}) => {
  test.skip(rows.length < 2, "Shopping list needs at least two recipes");
  const one = rows.find((r: { id: string }) => r.id === "focaccia") || rows[0];
  const two =
    rows.find((r: { id: string }) => r.id === "sprinkle-cookies") || rows[1];
  await page.goto(one.url);
  await page.getByRole("button", { name: "Add to shopping list" }).click();
  await page.goto("./shopping-list/");
  await expect(page.getByRole("link", { name: one.name })).toBeVisible();
  await page.getByRole("searchbox", { name: "Find a recipe" }).fill(two.name);
  await page
    .getByRole("button", { name: "+ " + two.name, exact: true })
    .click();
  const multiplier = page.getByLabel("Batch multiplier for " + two.name);
  await multiplier.selectOption("2");
  await expect(page.locator("#shopping-count")).toHaveText("2");
  await page.getByLabel("Add a grocery item").fill("dish soap");
  await page.getByRole("button", { name: "Add item" }).click();
  const soap = page.getByText("dish soap", { exact: true });
  await expect(soap).toBeVisible();
  const checkbox = page
    .locator(".grocery-item", { hasText: "dish soap" })
    .getByRole("checkbox");
  await checkbox.check();
  await page.reload();
  await expect(page.getByLabel("Batch multiplier for " + two.name)).toHaveValue(
    "2",
  );
  await expect(
    page
      .locator(".grocery-item", { hasText: "dish soap" })
      .getByRole("checkbox"),
  ).toBeChecked();
  await page
    .getByRole("button", { name: "Remove " + one.name, exact: true })
    .click();
  await expect(page.locator("#shopping-count")).toHaveText("1");
});

test("shopping list exports text and clears only after confirmation", async ({
  page,
}) => {
  test.skip(!first, "Empty cookbook");
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (value: string) => {
          (window as any).__copied = value;
        },
      },
    });
  });
  await page.goto(first.url);
  await page.getByRole("button", { name: "Add to shopping list" }).click();
  await page.goto("./shopping-list/");
  await page.getByRole("button", { name: "Copy text" }).click();
  await expect(page.getByRole("status")).toContainText("copied");
  const copied = await page.evaluate(() => (window as any).__copied as string);
  expect(copied).toContain("Doughpamine shopping list");
  await page.getByRole("button", { name: "Clear list" }).click();
  await page.getByRole("button", { name: "Keep list" }).click();
  await expect(page.locator("#shopping-count")).toHaveText("1");
  await page.getByRole("button", { name: "Clear list" }).click();
  await page
    .getByRole("button", { name: "Clear list", exact: true })
    .last()
    .click();
  await expect(page.locator("#shopping-count")).toHaveText("0");
  await page.getByLabel("Add a grocery item").fill("paper towels");
  await page.getByRole("button", { name: "Add item" }).click();
  await page.getByRole("button", { name: "Clear list" }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByText("paper towels", { exact: true })).toBeVisible();
});

test("shopping list aggregates compatible recipe amounts and supports native share", async ({
  page,
}) => {
  const flour = rows.find((r: { id: string }) => r.id === "focaccia");
  const pancakes = rows.find(
    (r: { id: string }) => r.id === "thicc-pancakes-half",
  );
  test.skip(!flour || !pancakes, "Expected migration fixture recipes");
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: async (payload: { text: string }) => {
        (window as any).__shared = payload.text;
      },
    });
  });
  await page.goto(flour.url);
  await page.getByRole("button", { name: "Add to shopping list" }).click();
  await page.goto(pancakes.url);
  await page.getByRole("button", { name: "Add to shopping list" }).click();
  await page.goto("./shopping-list/");
  await expect(page.getByText("33 g Sugar", { exact: true })).toBeVisible();
  await page
    .getByLabel("Batch multiplier for " + pancakes.name)
    .selectOption("2");
  await expect(page.getByText("61 g Sugar", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Share list" }).click();
  await expect(page.getByRole("status")).toContainText("Choose a destination");
  expect(
    await page.evaluate(() => (window as any).__shared as string),
  ).toContain("61 g Sugar");
});

test("shopping list keeps incompatible units and ranges distinct and pantry matching exact", async ({
  page,
}) => {
  const focaccia = rows.find((r: { id: string }) => r.id === "focaccia");
  const cookies = rows.find((r: { id: string }) => r.id === "sprinkle-cookies");
  const sourdough = rows.find((r: { id: string }) => r.id === "sourdough");
  const agua = rows.find(
    (r: { id: string }) => r.id === "watermelon-agua-fresca",
  );
  test.skip(
    !focaccia || !cookies || !sourdough || !agua,
    "Expected recipe fixtures",
  );
  for (const recipe of [focaccia, cookies, sourdough, agua]) {
    await page.goto(recipe.url);
    await page.getByRole("button", { name: "Add to shopping list" }).click();
  }
  await page.goto("./shopping-list/");
  await page.getByLabel("Exclude pantry items").fill("water");
  await page.getByLabel("Exclude pantry items").press("Tab");
  await expect(
    page.getByText("284 g Warm filtered water", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("250–300 g Warm filtered water", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText("5 g Sugar", { exact: true })).toBeVisible();
  await expect(
    page.getByText("0.75 cups Sugar", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("1 Whole watermelon", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText("pinch of salt", { exact: true })).toBeVisible();
  await accessible(page);
  await fits(page);
});

test("shopping list share falls back to clipboard and download has readable contents", async ({
  page,
}) => {
  test.skip(!first, "Empty cookbook");
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: undefined,
    });
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (value: string) => {
          (window as any).__copied = value;
        },
      },
    });
  });
  await page.goto(first.url);
  await page.getByRole("button", { name: "Add to shopping list" }).click();
  await page.goto("./shopping-list/");
  await page.getByRole("button", { name: "Share list" }).click();
  await expect(page.getByRole("status")).toContainText("List copied");
  expect(
    await page.evaluate(() => (window as any).__copied as string),
  ).toContain("Doughpamine shopping list");
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download" }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("doughpamine-shopping-list.txt");
  const stream = await download.createReadStream();
  let contents = "";
  for await (const chunk of stream!) contents += chunk.toString();
  expect(contents).toContain("Doughpamine shopping list");
  expect(contents).toContain("sprinkles");
});

test("failed native sharing leaves clipboard copy for its own user tap", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: async () => {
        throw new Error("share unavailable");
      },
    });
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (text: string) => {
          (window as any).__copiedAfterShareFailure = text;
        },
      },
    });
  });
  await page.goto("shopping-list/");
  await page.getByRole("button", { name: "Share list" }).click();
  await expect(page.getByRole("status")).toContainText(
    "could not open the share menu (Error)",
  );
  expect(
    await page.evaluate(() => (window as any).__copiedAfterShareFailure),
  ).toBeUndefined();
  await page.getByRole("button", { name: "Copy text" }).click();
  await expect(page.getByRole("status")).toContainText("Shopping list copied");
  expect(
    await page.evaluate(() => (window as any).__copiedAfterShareFailure),
  ).toContain("Doughpamine shopping list");
});

test("share tap immediately reports that the native menu is opening", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: () => new Promise<void>(() => {}),
    });
  });
  await page.goto("shopping-list/");
  await page.getByRole("button", { name: "Share list" }).click();
  await expect(page.getByRole("status")).toHaveText("Opening the share menu…");
});

test("shopping list refreshes selections changed in another tab", async ({
  page,
}) => {
  test.skip(!first, "Empty cookbook");
  await page.goto("./shopping-list/");
  const otherTab = await page.context().newPage();
  await otherTab.goto(first.url);
  await otherTab.getByRole("button", { name: "Add to shopping list" }).click();
  await expect(page.getByRole("link", { name: first.name })).toBeVisible();
  await expect(page.getByText("Sprinkles", { exact: false })).toBeVisible();
  await otherTab.close();
});

test("confirmed clearing invalidates an in-flight recipe add", async ({
  page,
}) => {
  const focaccia = rows.find((r: { id: string }) => r.id === "focaccia");
  const cookies = rows.find((r: { id: string }) => r.id === "sprinkle-cookies");
  test.skip(!focaccia || !cookies, "Expected recipe fixtures");
  await page.goto(focaccia.url);
  await page.getByRole("button", { name: "Add to shopping list" }).click();
  await page.goto("./shopping-list/");
  let release!: () => void;
  let arrived!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const requestArrived = new Promise<void>((resolve) => {
    arrived = resolve;
  });
  await page.route("**/recipes/sprinkle-cookies/recipe.json", async (route) => {
    arrived();
    await gate;
    await route.continue();
  });
  await page
    .getByRole("searchbox", { name: "Find a recipe" })
    .fill(cookies.name);
  await page
    .getByRole("button", { name: "+ " + cookies.name, exact: true })
    .click();
  await requestArrived;
  await page.getByRole("button", { name: "Clear list" }).click();
  await page
    .getByRole("button", { name: "Clear list", exact: true })
    .last()
    .click();
  release();
  await expect(page.getByRole("button", { name: "Share list" })).toBeEnabled();
  await expect(page.locator("#shopping-count")).toHaveText("0");
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          Object.keys(
            JSON.parse(localStorage.getItem("doughpamine-shopping-v1") || "{}")
              .recipes || {},
          ).length,
      ),
    )
    .toBe(0);
});

test("unavailable saved recipes can be removed to restore export actions", async ({
  page,
}) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      "doughpamine-shopping-v1",
      JSON.stringify({ recipes: { "retired-recipe": 1 } }),
    ),
  );
  await page.goto("./shopping-list/");
  await expect(
    page.getByText("Recipe unavailable (retired-recipe)"),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Share list" })).toBeDisabled();
  await page
    .getByRole("button", { name: "Remove unavailable recipe retired-recipe" })
    .click();
  await expect(page.getByRole("button", { name: "Share list" })).toBeEnabled();
  await expect(
    page.getByRole("button", { name: "Retry loading recipes" }),
  ).toBeHidden();
});

test("shopping list preserves small quantities, notes and grocery categories", async ({
  page,
}) => {
  const fixture = {
    schema_version: 1,
    id: "shopping-fixture",
    name: "Shopping fixture",
    category: "other",
    ingredients: [
      {
        group: "Ingredients",
        items: [
          {
            name: "Burrata",
            quantity: { min: 2, max: 4 },
            unit: "oz",
            original: "2–4 oz burrata",
          },
          {
            name: "Saffron",
            quantity: 0.000005,
            unit: "kg",
            original: "0.000005 kg saffron",
          },
          { name: "Eggs", quantity: 1, unit: null, original: "1 egg" },
          { name: "Eggplant", quantity: 1, unit: null, original: "eggplant" },
          {
            name: "Apple cider vinegar",
            quantity: 1,
            unit: "tbsp",
            original: "1 tbsp apple cider vinegar",
          },
          {
            name: "Avocado oil",
            quantity: 1,
            unit: "tbsp",
            original: "1 tbsp avocado oil",
          },
          {
            name: "Vegetable oil",
            quantity: 1,
            unit: "tbsp",
            original: "1 tbsp vegetable oil",
          },
          {
            name: "Salt",
            quantity: null,
            unit: null,
            original: "Salt",
            qualifier: "to taste",
            optional: true,
          },
          {
            name: "Long beans",
            quantity: null,
            unit: null,
            original: "Long beans",
            substitutions: Array.from({ length: 10 }, (_, index) =>
              `alternative ${index} `.repeat(12),
            ),
          },
        ],
      },
    ],
  };
  await page.addInitScript(() => {
    if (!localStorage.getItem("doughpamine-shopping-v1"))
      localStorage.setItem(
        "doughpamine-shopping-v1",
        JSON.stringify({ recipes: { "shopping-fixture": 1 } }),
      );
  });
  await page.route("**/recipe-index.json", (route) =>
    route.fulfill({
      json: [
        {
          id: fixture.id,
          name: fixture.name,
          url: "/recipes/shopping-fixture/",
          json: "/recipes/shopping-fixture/recipe.json",
          revision: "fixture",
        },
      ],
    }),
  );
  await page.route("**/recipes/shopping-fixture/recipe.json", (route) =>
    route.fulfill({ json: { recipe: fixture, revision: "fixture" } }),
  );
  await page.goto("./shopping-list/");
  await expect(page.getByText("2–4 oz Burrata", { exact: true })).toBeVisible();
  await expect(
    page.getByText("0.000005 kg Saffron", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText("1 Egg", { exact: true })).toBeVisible();
  await expect(
    page.getByText("Salt (to taste, optional)", { exact: true }),
  ).toBeVisible();
  const eggplant = page.getByText("1 Eggplant", { exact: true });
  await expect(
    eggplant
      .locator("xpath=ancestor::section[contains(@class, 'grocery-group')]")
      .getByRole("heading", { name: "Produce" }),
  ).toBeVisible();
  const longIngredient = page.locator(".grocery-item", {
    hasText: "Long beans",
  });
  await longIngredient.getByRole("checkbox").check();
  const checkedBeforeReload = await page.evaluate(() =>
    Object.values(
      JSON.parse(localStorage.getItem("doughpamine-shopping-v1") || "{}")
        .checked || {},
    ).includes(true),
  );
  expect(checkedBeforeReload).toBe(true);
  const savedCheckedKeyLength = await page.evaluate(() =>
    Math.max(
      0,
      ...Object.keys(
        JSON.parse(localStorage.getItem("doughpamine-shopping-v1") || "{}")
          .checked || {},
      ).map((id) => id.length),
    ),
  );
  expect(savedCheckedKeyLength).toBeGreaterThan(1000);
  await page.reload();
  const checkedAfterReload = await page.evaluate(() =>
    Object.values(
      JSON.parse(localStorage.getItem("doughpamine-shopping-v1") || "{}")
        .checked || {},
    ).includes(true),
  );
  expect(checkedAfterReload).toBe(true);
  await expect(
    page
      .locator(".grocery-item", { hasText: "Long beans" })
      .getByRole("checkbox"),
  ).toBeChecked();
  for (const oil of ["Apple cider vinegar", "Avocado oil", "Vegetable oil"]) {
    await expect(
      page
        .getByText(new RegExp(oil))
        .locator("xpath=ancestor::section[contains(@class, 'grocery-group')]")
        .getByRole("heading", { name: "Oils, spices & sauces" }),
    ).toBeVisible();
  }
});

test("a second-tab edit is preserved while a recipe is loading", async ({
  page,
}) => {
  const focaccia = rows.find((r: { id: string }) => r.id === "focaccia");
  test.skip(!focaccia, "Expected recipe fixture");
  await page.goto("./shopping-list/");
  let release!: () => void;
  let arrived!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const requestArrived = new Promise<void>((resolve) => {
    arrived = resolve;
  });
  await page.route("**/recipes/focaccia/recipe.json", async (route) => {
    arrived();
    await gate;
    await route.continue();
  });
  await page
    .getByRole("searchbox", { name: "Find a recipe" })
    .fill(focaccia.name);
  await page
    .getByRole("button", { name: "+ " + focaccia.name, exact: true })
    .click();
  await requestArrived;
  const otherTab = await page.context().newPage();
  await otherTab.goto("./shopping-list/");
  await otherTab.getByLabel("Add a grocery item").fill("paper towels");
  await otherTab.getByRole("button", { name: "Add item" }).click();
  release();
  await expect(page.getByRole("link", { name: focaccia.name })).toBeVisible();
  await expect(page.getByText("paper towels", { exact: true })).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          JSON.parse(localStorage.getItem("doughpamine-shopping-v1") || "{}")
            .manual?.length,
      ),
    )
    .toBe(1);
  await otherTab.close();
});

test("an in-flight add preserves a multiplier changed in another tab", async ({
  page,
}) => {
  const focaccia = rows.find((r: { id: string }) => r.id === "focaccia");
  test.skip(!focaccia, "Expected recipe fixture");
  await page.goto("./shopping-list/");
  let release!: () => void;
  let arrived!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const requestArrived = new Promise<void>((resolve) => {
    arrived = resolve;
  });
  await page.route("**/recipes/focaccia/recipe.json", async (route) => {
    arrived();
    await gate;
    await route.continue();
  });
  await page
    .getByRole("searchbox", { name: "Find a recipe" })
    .fill(focaccia.name);
  await page
    .getByRole("button", { name: "+ " + focaccia.name, exact: true })
    .click();
  await requestArrived;
  const otherTab = await page.context().newPage();
  await otherTab.goto(focaccia.url);
  await otherTab.getByRole("button", { name: "Add to shopping list" }).click();
  await otherTab.goto("./shopping-list/");
  await otherTab
    .getByLabel("Batch multiplier for " + focaccia.name)
    .selectOption("3");
  release();
  await expect(page.getByRole("button", { name: "Share list" })).toBeEnabled();
  await expect(
    page.getByLabel("Batch multiplier for " + focaccia.name),
  ).toHaveValue("3");
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          JSON.parse(localStorage.getItem("doughpamine-shopping-v1") || "{}")
            .recipes?.focaccia,
      ),
    )
    .toBe(3);
  await otherTab.close();
});

test("unsaved list changes remain visible after storage writes fail", async ({
  page,
}) => {
  const firstRecipe = rows.find((r: { id: string }) => r.id === "focaccia");
  const secondRecipe = rows.find((r: { id: string }) => r.id === "waffles");
  test.skip(!firstRecipe || !secondRecipe, "Expected recipe fixtures");
  await page.addInitScript(() => {
    localStorage.setItem(
      "doughpamine-shopping-v1",
      JSON.stringify({
        recipes: {},
        checked: {},
        manual: [{ id: "paper", text: "paper towels" }],
        pantry: [],
        epoch: 0,
      }),
    );
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key === "doughpamine-shopping-v1")
        throw new DOMException("Storage full", "QuotaExceededError");
      original.call(this, key, value);
    };
  });
  await page.goto("./shopping-list/");
  for (const recipe of [firstRecipe, secondRecipe]) {
    await page
      .getByRole("searchbox", { name: "Find a recipe" })
      .fill(recipe.name);
    await page
      .getByRole("button", { name: "+ " + recipe.name, exact: true })
      .click();
    await expect(page.getByRole("link", { name: recipe.name })).toBeVisible();
  }
  await expect(page.locator("#shopping-count")).toHaveText("2");
  await expect(page.getByText("paper towels", { exact: true })).toBeVisible();
  await expect(page.getByRole("status")).toContainText("could not save");
});

test("a failed clear stays cleared across later additions and page restoration", async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      "doughpamine-shopping-v1",
      JSON.stringify({
        recipes: { focaccia: 1 },
        checked: {},
        manual: [],
        pantry: [],
        epoch: 0,
      }),
    );
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key === "doughpamine-shopping-v1")
        throw new DOMException("Storage full", "QuotaExceededError");
      original.call(this, key, value);
    };
  });
  await page.goto("./shopping-list/");
  await expect(page.getByLabel("Batch multiplier for Focaccia")).toBeVisible();
  await page.getByRole("button", { name: "Clear list" }).click();
  await page
    .getByRole("button", { name: "Clear list", exact: true })
    .last()
    .click();
  await expect(page.locator("#shopping-count")).toHaveText("0");
  await page.getByRole("searchbox", { name: "Find a recipe" }).fill("Waffles");
  await page.getByRole("button", { name: "+ Waffles", exact: true }).click();
  await expect(page.getByRole("link", { name: "Waffles" })).toBeVisible();
  await expect(
    page.locator("#selected-recipes").getByRole("link", { name: "Focaccia" }),
  ).toHaveCount(0);
  await page.evaluate(() =>
    window.dispatchEvent(
      new PageTransitionEvent("pageshow", { persisted: true }),
    ),
  );
  await expect(
    page.locator("#selected-recipes").getByRole("link", { name: "Waffles" }),
  ).toBeVisible();
  await expect(
    page.locator("#selected-recipes").getByRole("link", { name: "Focaccia" }),
  ).toHaveCount(0);
});

test("a successful retry clears old loading errors", async ({ page }) => {
  let attempts = 0;
  await page.route("**/recipe-index.json", async (route) => {
    attempts++;
    if (attempts === 1) await route.fulfill({ status: 503 });
    else await route.continue();
  });
  await page.goto("./shopping-list/");
  await expect(
    page.getByRole("button", { name: "Retry loading recipes" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Retry loading recipes" }).click();
  await expect(page.getByRole("button", { name: "Share list" })).toBeEnabled();
  await expect(
    page.getByRole("button", { name: "Retry loading recipes" }),
  ).toBeHidden();
  await expect(page.getByRole("status")).not.toContainText(
    "could not be loaded",
  );
});

test("more than 1,000 checked ingredients survive later saves", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const checked = Object.fromEntries(
      Array.from({ length: 1_001 }, (_, index) => [
        `checked-item-${index}`,
        true,
      ]),
    );
    localStorage.setItem(
      "doughpamine-shopping-v1",
      JSON.stringify({
        recipes: {},
        checked,
        manual: [],
        pantry: [],
        epoch: 0,
      }),
    );
  });
  await page.goto("./shopping-list/");
  await expect(page.getByRole("button", { name: "Share list" })).toBeEnabled();
  await page.getByLabel("Add a grocery item").fill("dish soap");
  await page.getByRole("button", { name: "Add item" }).click();
  const savedCount = await page.evaluate(
    () =>
      Object.keys(
        JSON.parse(localStorage.getItem("doughpamine-shopping-v1") || "{}")
          .checked || {},
      ).length,
  );
  expect(savedCount).toBe(1_001);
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
