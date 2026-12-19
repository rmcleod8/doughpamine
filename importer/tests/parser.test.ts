import { describe, expect, test } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { adapt } from "../src/adapters";
import { ingredient, quantity } from "../src/parser/measure";
import { step } from "../src/parser/steps";
import { errors } from "../src/validator";
import { asYaml } from "../src/serializer";
import fixture from "../../tests/fixtures/sprinkle-cookies.json";
import measurements from "../../tests/fixtures/measurements.json";
import cases from "../../tests/fixtures/validation.json";

describe("measurements", () => {
  for (const [text, amount, unit, name] of measurements) {
    test(String(text), () => {
      expect(ingredient(String(text), true)).toMatchObject({
        original: text,
        quantity: amount,
        unit,
        name,
      });
    });
  }
  for (const bad of [
    "1/0",
    "0",
    "-5",
    "8–2",
    "1..2",
    "NaN",
    "Infinity",
    "9e99",
    "0.0",
  ]) {
    test("review " + bad, () => {
      expect(quantity(bad)).toBeUndefined();
      expect(ingredient(bad + " cups sugar", true)).toBeUndefined();
    });
  }
  test("optional", () =>
    expect(ingredient("2 eggs (optional)")).toMatchObject({
      optional: true,
      name: "eggs",
    }));
});

test("group headings, ordered instructions and original text", () => {
  const text =
    "Birthday cake\nCategory: Desserts\nTags: Party, CAKE\nPrep: 20 min\nIngredients:\nDough:\n2 eggs\n.75 cup sugar\nCoating:\nsprinkles\nDirections:\n1. Mix.\n2) Chill for 1 hour.\n3. Bake at 350°F for 9–11 minutes.\nNotes:\nFamily favorite.";
  const result = adapt(text);
  expect(result.originalText).toBe(text);
  expect(result.unresolvedLines).toEqual([]);
  expect(result.recipe).toMatchObject({
    id: "birthday-cake",
    category: "desserts",
    tags: ["party", "cake"],
    timing: { prep_minutes: 20 },
    notes: ["Family favorite."],
  });
  expect(result.recipe.ingredients!.map((group) => group.group)).toEqual([
    "Dough",
    "Coating",
  ]);
  expect(result.recipe.instructions).toEqual([
    { text: "Mix." },
    { text: "Chill for 1 hour.", timer_seconds: 3600 },
    {
      text: "Bake at 350°F for 9–11 minutes.",
      temperature: { value: 350, unit: "F" },
    },
  ]);
  expect(errors(result.recipe)).toEqual([]);
});

test("unrecognized text is queued in order", () => {
  const result = adapt(
    "Cake\nmaybe more?\nIngredients:\n2 eggs\n1/0 cup oil\nsome amount of flour?\nInstructions:\nMix.",
  );
  expect(result.unresolvedLines.map((l) => l.text)).toEqual([
    "maybe more?",
    "1/0 cup oil",
    "some amount of flour?",
  ]);
  expect(result.unresolvedLines[1]).toMatchObject({
    line: 5,
    group: 0,
    item: 1,
    step: 0,
  });
});
test("timer extraction keeps ambiguous durations in the text", () => {
  for (const text of [
    "9–11 minutes",
    "about 15 min",
    "1 hour and 5 minutes",
    "1/2 hour",
    "5 or 6 minutes",
    "10 to 15 seconds",
  ]) {
    expect(step(text)).toEqual({ text });
  }
  expect(step("Heat at 180 °C for 12 minutes.")).toMatchObject({
    timer_seconds: 720,
    temperature: { value: 180, unit: "C" },
  });
});

test("current recipe YAML and JSON round-trip", () => {
  for (const path of readdirSync("recipes", { recursive: true })) {
    if (typeof path !== "string" || !path.endsWith(".yaml")) continue;
    const recipe = adapt(
      readFileSync("recipes/" + path, "utf8"),
      "yaml",
    ).recipe;
    expect(adapt(asYaml(recipe), "yaml").recipe).toEqual(recipe);
  }
  expect(adapt(JSON.stringify(fixture)).recipe).toEqual(fixture);
  expect(adapt(asYaml(adapt(JSON.stringify(fixture)).recipe)).recipe).toEqual(
    fixture,
  );
});

for (const { patch, valid } of cases) {
  test("shared validation " + JSON.stringify(patch), () => {
    expect(errors({ ...fixture, ...patch }).length === 0).toBe(valid);
  });
}

test("rejects untrusted or excessive documents", () => {
  for (const text of [
    "schema_version: 1\nx: &x hi\nb: *x",
    "schema_version: 1\nid: bad\nid: test",
    "schema_version: 1\nname: !!str data",
    "schema_version: 1\nid: !unsafe data",
    "schema_version: 1\n__proto__: {}",
    '{"status":"draft","status":"published"}',
    '{"__proto__":{"polluted":true}}',
    "[".repeat(2000) + "]".repeat(2000),
    "z".repeat(131073),
    "Title\n" + "a\n".repeat(2000),
    "🌿".repeat(33000),
  ])
    expect(() => adapt(text)).toThrow();
});
