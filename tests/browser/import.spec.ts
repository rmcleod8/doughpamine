import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { parse } from "yaml";
import { accessible, fits } from "./helpers";

const paste =
  "Test loaves\nCategory: Bread\nIngredients\nDough:\n500g flour\nSALT??\n1 ½ cups water\nDirections\n1. Mix.\n2. Rest for 1 hour.\n3. Bake at 350°F for 9–11 minutes.";
async function enableSubmissionApi(page: import("@playwright/test").Page) {
  await page.addInitScript(() => {
    const original = Document.prototype.getElementById;
    Document.prototype.getElementById = function (id: string) {
      const element = original.call(this, id);
      if (id === "importer")
        element?.setAttribute("data-api-origin", window.location.origin);
      return element;
    };
  });
}
function corsHeaders(route: import("@playwright/test").Route) {
  return {
    "Access-Control-Allow-Origin":
      route.request().headers().origin ?? "https://doughpamine.kitchen",
    "Access-Control-Allow-Credentials": "true",
  };
}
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
  page.on("request", (request) => {
    if (request.method() !== "GET" && request.postData())
      sent.push(request.url());
  });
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

async function printedPhoto(
  page: import("@playwright/test").Page,
  title = "Lemon Cake",
) {
  return page.evaluate((title) => {
    const canvas = document.createElement("canvas");
    canvas.width = 1800;
    canvas.height = 700;
    const context = canvas.getContext("2d")!;
    context.fillStyle = "white";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = "black";
    context.font = "bold 76px Arial";
    context.fillText(title, 70, 140);
    context.font = "54px Arial";
    context.fillText("1 1/2 cups flour", 70, 270);
    context.fillText("350 degrees F", 70, 390);
    context.fillText("Bake 9 to 11 minutes", 70, 510);
    return canvas.toDataURL("image/png").split(",")[1];
  }, title);
}
test("loads OCR only on request and reads a local printed recipe image", async ({
  page,
}) => {
  const ocrRequests: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/assets/ocr/")) ocrRequests.push(request.url());
    expect(request.url()).not.toMatch(/github\.com|jsdelivr|unpkg/);
  });
  await page.goto("./");
  await page.goto("recipes/sprinkle-cookies/");
  await page.goto("import/");
  const storage = () =>
    page.evaluate(async () => [
      JSON.stringify(localStorage),
      JSON.stringify(sessionStorage),
      typeof indexedDB.databases === "function"
        ? await indexedDB.databases()
        : [],
    ]);
  const before = await storage();
  const origin = new URL(page.url()).origin;
  const unexpected: string[] = [];
  page.context().on("request", (request) => {
    const url = new URL(request.url());
    if (url.protocol === "blob:" || url.protocol === "data:") return;
    if (
      url.origin !== origin ||
      request.method() !== "GET" ||
      url.search ||
      !/\/assets\/ocr\/(entry\.js|7\.0\.0\/(worker\.min\.js|eng\.traineddata\.gz|tesseract-core-(?:(?:relaxed)?simd-)?lstm\.wasm\.js))$/.test(
        url.pathname,
      )
    )
      unexpected.push(url.pathname);
  });
  await expect.poll(() => ocrRequests.length).toBe(0);
  await page.getByRole("button", { name: "Import from photo" }).click();
  const image = await printedPhoto(page);
  await page.locator("#scan-files").setInputFiles({
    name: "recipe.png",
    mimeType: "image/png",
    buffer: Buffer.from(image, "base64"),
  });
  await expect(page.locator(".scan-thumbnail")).toHaveCount(1);
  await page.locator("#scan-files").setInputFiles({
    name: "second.png",
    mimeType: "image/png",
    buffer: Buffer.from(await printedPhoto(page, "Lemon Icing"), "base64"),
  });
  await expect(page.locator(".scan-thumbnail")).toHaveCount(2);
  await page.getByRole("button", { name: "Move earlier: Page 2" }).click();
  await expect(
    page.getByRole("button", { name: "Extract text" }),
  ).toBeEnabled();
  await page.getByRole("button", { name: "Extract text" }).click();
  await expect(page.locator("#scan-result")).toBeVisible({ timeout: 120_000 });
  const extracted = (
    await page.locator("#original").inputValue()
  ).toLowerCase();
  expect(extracted).toMatch(/^lemon icing[\s\S]+\n\nlemon cake/);
  expect(extracted).toContain("1 1/2 cups flour");
  expect(extracted).toContain("350 degrees f");
  expect(extracted).toContain("9 to 11 minutes");
  expect(extracted).toContain("bake");
  expect(ocrRequests.some((url) => url.endsWith("/worker.min.js"))).toBe(true);
  expect(ocrRequests.some((url) => url.endsWith("/eng.traineddata.gz"))).toBe(
    true,
  );
  expect(
    ocrRequests.every(
      (url) => new URL(url).origin === new URL(page.url()).origin,
    ),
  ).toBe(true);
  await page.locator("#original").fill("Keep existing");
  const corrected =
    "Lemon Cake\nCategory: Desserts\nIngredients\n1 ½ cups flour\nInstructions\n1. Bake at 350°F for 9–11 minutes.";
  page.once("dialog", (dialog) => dialog.dismiss());
  await page.locator("#scan-extract").click();
  await expect(page.locator("#scan-status")).toHaveText(
    "Existing recipe kept.",
  );
  await expect(page.locator("#original")).toHaveValue("Keep existing");
  page.once("dialog", (dialog) => dialog.accept());
  await page.locator("#scan-extract").click();
  await expect(page.locator("#original")).toHaveValue(/Lemon Icing/i);
  await page.locator("#scan-reset").click();
  await expect(page.locator("#original")).toHaveValue(/Lemon Icing/i);
  await expect(page.locator("#paste textarea")).toHaveCount(1);
  await page.locator("#original").fill(corrected);
  await page.locator("#parse").click();
  await page.getByRole("button", { name: "Preview recipe" }).click();
  const yaml = await page.getByLabel("Recipe YAML").inputValue();
  expect(parse(yaml).ingredients[0].items[0].original).toBe("1 ½ cups flour");
  expect(await page.getByLabel("Issue body").inputValue()).not.toMatch(
    /recipe\.png|degrees F|base64/,
  );
  expect(await storage()).toEqual(before);
  expect(unexpected).toEqual([]);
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
  test.skip(
    (await page.locator("#importer").getAttribute("data-api-origin")) !== "",
    "Manual fallback path requires the API to be disabled",
  );
  const outbound: string[] = [];
  const apiCalls: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("github.com")) outbound.push(request.url());
    if (request.url().includes("/api/")) apiCalls.push(request.url());
  });
  await page
    .locator("#original")
    .fill("Bread\nIngredients\n500g flour\nDirections\n1. Mix.");
  await page.locator("#parse").click();
  await page.getByRole("button", { name: "Preview recipe" }).click();
  await expect(page.getByText("Use a GitHub issue instead")).toBeVisible();
  await expect(page.getByRole("button", { name: "Import recipe" })).toHaveCount(
    0,
  );
  await expect(
    page.getByRole("link", { name: "Add Recipe on GitHub" }),
  ).toBeVisible();
  expect(outbound).toEqual([]);
  expect(apiCalls).toEqual([]);
  const link = page.getByRole("link", { name: "Add Recipe on GitHub" });
  const url = new URL((await link.getAttribute("href"))!);
  expect(url.origin + url.pathname).toBe(
    "https://github.com/rmcleod8/doughpamine/issues/new",
  );
  expect(url.searchParams.get("body")).not.toContain("original_text");
  await page.getByRole("checkbox", { name: /Include the original/ }).check();
  await page.getByText("View issue body").click();
  expect(await page.getByLabel("Issue body").inputValue()).toContain(
    '"approve_original":true',
  );
  await expect(
    page.getByRole("link", { name: "Open blank GitHub issue" }),
  ).toBeVisible();
  expect(outbound).toEqual([]);
  expect(apiCalls).toEqual([]);
});

test("OAuth denial is visible on the initial import screen", async ({
  page,
}) => {
  await page.goto("import/?auth=denied");
  await expect(page.getByRole("alert")).toContainText(
    "That GitHub account is not authorized",
  );
});

test("authorized import submits only after an explicit click", async ({
  page,
}) => {
  await enableSubmissionApi(page);
  let sent: Record<string, unknown> | undefined;
  await page.route("**/api/session", (route) =>
    route.fulfill({
      contentType: "application/json",
      headers: corsHeaders(route),
      body: JSON.stringify({
        authenticated: true,
        authorized: true,
        user: { id: 19917124, login: "rmcleod8" },
        csrfToken: "csrf-test-token",
      }),
    }),
  );
  await page.route("**/api/issues", async (route) => {
    if (route.request().method() === "OPTIONS") {
      await route.fulfill({
        status: 204,
        headers: {
          ...corsHeaders(route),
          "Access-Control-Allow-Methods": "POST, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type, X-CSRF-Token",
        },
      });
      return;
    }
    sent = route.request().postDataJSON();
    await route.fulfill({
      contentType: "application/json",
      status: 201,
      headers: corsHeaders(route),
      body: JSON.stringify({
        issueNumber: 42,
        issueUrl: "https://github.com/rmcleod8/doughpamine/issues/42",
      }),
    });
  });
  await page.goto("import/");
  await page
    .locator("#original")
    .fill("Bread\nIngredients\n500g flour\nDirections\n1. Mix.");
  await page.locator("#parse").click();
  await page.getByRole("button", { name: "Preview recipe" }).click();
  expect(sent).toBeUndefined();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  await page.getByRole("button", { name: "Import recipe" }).click();
  await expect(page.getByRole("status").first()).toContainText(
    "Recipe submitted as issue #42",
  );
  expect(sent).toMatchObject({
    title: expect.stringMatching(/^Recipe · create /),
    body: expect.stringContaining("doughpamine:recipe:v1"),
    idempotencyKey: expect.any(String),
  });
});

test("unauthorized GitHub account cannot submit through the importer", async ({
  page,
}) => {
  await enableSubmissionApi(page);
  let requests = 0;
  await page.route("**/api/session", (route) =>
    route.fulfill({
      contentType: "application/json",
      headers: corsHeaders(route),
      body: JSON.stringify({
        authenticated: true,
        authorized: false,
        user: { id: 987654, login: "not-allowed" },
      }),
    }),
  );
  await page.route("**/api/issues", async (route) => {
    if (route.request().method() === "OPTIONS") {
      await route.fulfill({
        status: 204,
        headers: {
          ...corsHeaders(route),
          "Access-Control-Allow-Methods": "POST, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type, X-CSRF-Token",
        },
      });
      return;
    }
    requests += 1;
    await route.fulfill({ status: 201 });
  });
  await page.goto("import/");
  await page
    .locator("#original")
    .fill("Bread\nIngredients\n500g flour\nDirections\n1. Mix.");
  await page.locator("#parse").click();
  await page.getByRole("button", { name: "Preview recipe" }).click();
  await page.getByRole("button", { name: "Import recipe" }).click();
  await expect(page.getByRole("status").first()).toContainText(
    "This GitHub account is not authorized",
  );
  expect(requests).toBe(0);
});

test("unauthenticated import prompts for sign-in without sending the recipe", async ({
  page,
}) => {
  await enableSubmissionApi(page);
  let requests = 0;
  await page.route("**/api/session", (route) =>
    route.fulfill({
      contentType: "application/json",
      headers: corsHeaders(route),
      body: JSON.stringify({ authenticated: false }),
    }),
  );
  await page.route("**/api/issues", async (route) => {
    if (route.request().method() === "OPTIONS") {
      await route.fulfill({
        status: 204,
        headers: {
          ...corsHeaders(route),
          "Access-Control-Allow-Methods": "POST, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type, X-CSRF-Token",
        },
      });
      return;
    }
    requests += 1;
    await route.fulfill({ status: 201 });
  });
  await page.goto("import/");
  await page
    .locator("#original")
    .fill("Bread\nIngredients\n500g flour\nDirections\n1. Mix.");
  await page.locator("#parse").click();
  await page.getByRole("button", { name: "Preview recipe" }).click();
  await expect(
    page.getByRole("link", { name: "Sign in with GitHub" }),
  ).toBeVisible();
  expect(requests).toBe(0);
  await page.getByRole("button", { name: "Import recipe" }).click();
  await expect(page.getByRole("status").first()).toContainText(
    "Sign in in the new tab",
  );
  expect(requests).toBe(0);
});

test("expired preview session offers a fresh sign-in link", async ({
  page,
}) => {
  await enableSubmissionApi(page);
  let sessions = 0;
  await page.route("**/api/session", (route) => {
    sessions += 1;
    return route.fulfill({
      contentType: "application/json",
      body: JSON.stringify(
        sessions === 1
          ? {
              authenticated: true,
              authorized: true,
              user: { id: 19917124, login: "rmcleod8" },
              csrfToken: "csrf-test-token",
            }
          : { authenticated: false },
      ),
    });
  });
  await page.goto("import/");
  await page
    .locator("#original")
    .fill("Bread\nIngredients\n500g flour\nDirections\n1. Mix.");
  await page.locator("#parse").click();
  await page.getByRole("button", { name: "Preview recipe" }).click();
  await page.getByRole("button", { name: "Import recipe" }).click();
  await expect(
    page.getByRole("link", { name: "Sign in with GitHub" }),
  ).toBeVisible();
});

test("signed-in user can sign out before submitting", async ({ page }) => {
  await enableSubmissionApi(page);
  let submitted = false;
  await page.route("**/api/session", (route) =>
    route.fulfill({
      contentType: "application/json",
      headers: corsHeaders(route),
      body: JSON.stringify({
        authenticated: true,
        authorized: true,
        user: { id: 19917124, login: "rmcleod8" },
        csrfToken: "csrf-test-token",
      }),
    }),
  );
  await page.route("**/api/logout", (route) => {
    if (route.request().method() === "OPTIONS") {
      return route.fulfill({
        status: 204,
        headers: {
          ...corsHeaders(route),
          "Access-Control-Allow-Methods": "POST, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type, X-CSRF-Token",
        },
      });
    }
    return route.fulfill({
      contentType: "application/json",
      headers: corsHeaders(route),
      body: '{"ok":true}',
    });
  });
  await page.route("**/api/issues", async (route) => {
    if (route.request().method() === "OPTIONS") {
      await route.fulfill({
        status: 204,
        headers: {
          ...corsHeaders(route),
          "Access-Control-Allow-Methods": "POST, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type, X-CSRF-Token",
        },
      });
      return;
    }
    submitted = true;
    await route.fulfill({ status: 201 });
  });
  await page.goto("import/");
  await page
    .locator("#original")
    .fill("Bread\nIngredients\n500g flour\nDirections\n1. Mix.");
  await page.locator("#parse").click();
  await page.getByRole("button", { name: "Preview recipe" }).click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("status").first()).toContainText("Signed out");
  expect(submitted).toBe(false);
});

test("scans preserve drafts through cancellation, page changes and worker failure", async ({
  page,
}) => {
  await page.goto("import/");
  await page.locator("#original").fill("Existing draft");
  await page.getByRole("button", { name: "Import from photo" }).click();
  const file = {
    name: "private-card.png",
    mimeType: "image/png",
    buffer: Buffer.from(await printedPhoto(page), "base64"),
  };
  const picker = page.locator("#scan-files");
  const status = page.locator("#scan-status");
  await picker.setInputFiles({ ...file, buffer: Buffer.from("<svg></svg>") });
  await expect(status).toContainText("screenshot");
  await picker.setInputFiles(Array(4).fill(file));
  await expect(status).toContainText("no more than 3");
  await picker.setInputFiles([file, file]);
  await page
    .getByRole("button", { name: "Rotate 90° clockwise: Page 2" })
    .click();
  await page.getByRole("button", { name: "Move earlier: Page 2" }).click();
  await expect(page.locator(".scan-thumbnail").first()).toHaveClass(/turn-1/);
  await page.getByRole("button", { name: "Remove Page 1" }).click();
  await expect(page.locator(".scan-thumbnail")).toHaveCount(1);
  await page.setViewportSize({ width: 320, height: 700 });
  await page.getByText("Enlarge Page 1").click();
  await fits(page);
  await accessible(page);
  const worker = "**/ocr/7.0.0/worker.min.js";
  await page.route(worker, (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: "self.onmessage = () => {}",
    }),
  );
  await page.locator("#scan-extract").click();
  await page.locator("#scan-cancel").click();
  await expect(status).toContainText("cancelled");
  await page.unroute(worker);
  await page.route(worker, (route) => route.abort());
  await page.locator("#scan-extract").click();
  await expect(status).toContainText("Live Text");
  await expect(page.locator("#original")).toHaveValue("Existing draft");
  await expect(page.locator("#scan-extract")).toBeEnabled();
  await page.getByRole("button", { name: "Clear scan" }).click();
  await expect(page.locator(".scan-thumbnail")).toHaveCount(0);
  await expect(page.locator("#original")).toHaveValue("Existing draft");
});

test("iPhone Live Text paste can be cleaned and restored without OCR", async ({
  page,
}) => {
  const assets: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/assets/ocr/")) assets.push(r.url());
  });
  await page.goto("import/");
  const raw =
    "Ingredients\n• ½ cup flour\nDirections\n1) Mix the\nflour with water.";
  await page.locator("#original").fill(raw);
  await page.getByRole("button", { name: "iPhone Live Text" }).click();
  await page.getByRole("button", { name: "Clean up pasted text" }).click();
  await expect(page.locator("#original")).toHaveValue(
    "Ingredients\n½ cup flour\nDirections\n1. Mix the flour with water.",
  );
  await page.getByRole("button", { name: "Undo cleanup" }).click();
  await expect(page.locator("#original")).toHaveValue(raw);
  expect(assets).toEqual([]);
});
