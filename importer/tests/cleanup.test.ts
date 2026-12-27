import { expect, it } from "vitest";
import { cleanScanText } from "../src/ocr/cleanup";
it("keeps ingredients separate and rejoins wrapped instructions", () => {
  expect(
    cleanScanText(
      "Ingredients\r\n(1) 1½ cups flour\n▪2 eggs\nDirections\n1) Mix the\nflour and eggs\nuntil smooth.\n2) Bake at\n350°F for 9–11 minutes.",
    ),
  ).toBe(
    "Ingredients\n1½ cups flour\n2 eggs\nDirections\n1. Mix the flour and eggs until smooth.\n2. Bake at 350°F for 9–11 minutes.",
  );
});
it("preserves measurements, page boundaries and explicit list breaks", () => {
  const raw =
    "Method\n• Bake at −5°C\n• for 1.5 hours\n\n\nwith ¼ cup crème fraîche\nIngredients\n1.5 tsp salt\n1–2 eggs";
  expect(cleanScanText(raw)).toBe(
    "Method\nBake at −5°C\nfor 1.5 hours\n\nwith ¼ cup crème fraîche\nIngredients\n1.5 tsp salt\n1–2 eggs",
  );
});
it("cleans repeated OCR bullet letters only inside labeled lists", () => {
  expect(
    cleanScanText(
      "Equipment\ne whisk\ne bowl\nIngredients\ne ½ tsp salt\ne pinch of pepper\negg whites\nNotes\ne is a letter",
    ),
  ).toBe(
    "Equipment\nwhisk\nbowl\nIngredients\n½ tsp salt\npinch of pepper\negg whites\nNotes\ne is a letter",
  );
  expect(cleanScanText("Ingredients\ne number additive")).toBe(
    "Ingredients\ne number additive",
  );
});
it("keeps a wrapped numbered step and its conditional together", () => {
  expect(
    cleanScanText(
      "Instructions\n1. Scrape the bottom\nof the bowl.\nIf using a whisk, stir gently.\n2. Add the\nremaining flour.",
    ),
  ).toBe(
    "Instructions\n1. Scrape the bottom of the bowl. If using a whisk, stir gently.\n2. Add the remaining flour.",
  );
});
