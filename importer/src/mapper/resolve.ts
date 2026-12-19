import type { AdapterResult } from "../types";
import { ingredient } from "../parser/measure";
import { step } from "../parser/steps";

export type Choice = "ingredient" | "instruction" | "note" | "omit";

export function resolve(result: AdapterResult, choices: Choice[]) {
  const { recipe, unresolvedLines } = result;
  if (
    choices.length !== unresolvedLines.length ||
    choices.some((value) => !value)
  )
    throw Error("Choose a destination for every line.");
  // Work backwards at each recorded insertion point to preserve the source order.
  const notes: string[] = [];
  for (let i = unresolvedLines.length - 1; i >= 0; i--) {
    const line = unresolvedLines[i];
    const text = line.text.trim();
    switch (choices[i]) {
      case "ingredient": {
        const groups = (recipe.ingredients ??= []);
        if (!groups.length) groups.push({ group: "Ingredients", items: [] });
        const item = ingredient(text, true) ?? {
          original: text,
          name: text,
          quantity: null,
          unit: null,
        };
        groups[line.group].items.splice(line.item, 0, item);
        break;
      }
      case "instruction":
        (recipe.instructions ??= []).splice(line.step, 0, step(text));
        break;
      case "note":
        notes.unshift(text);
        break;
      case "omit":
        break;
      default:
        throw Error("Check the line choices.");
    }
  }
  if (notes.length) (recipe.notes ??= []).unshift(...notes);
  result.unresolvedLines = [];
}
