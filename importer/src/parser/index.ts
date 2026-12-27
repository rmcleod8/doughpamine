import type {
  AdapterResult,
  Group,
  Phase,
  Recipe,
  Step,
  Unresolved,
} from "../types";
import { categories, emptyRecipe, normalizeTags, slug } from "../mapper";
import { ingredient, quantity } from "./measure";
import { seconds, step } from "./steps";

const heading = /^(?:ingredients?|what you(?:'|’)ll need)\s*:?\s*$/i;
const directions =
  /^(?:instructions?|method|directions?|steps?|preparation|how to make(?: it)?)\s*:?\s*$/i;
const numbered =
  /^(?:(?:step\s+)?\d{1,3}[.):]|step\s+\d{1,3}\s*[-–—])\s+(.+)$/i;
const groupTitle =
  /^(dough|coating|filling|frosting|topping|sauce|garnish|icing|glaze|crust|dressing|batter|marinade)$/i;
export const instructionVerb =
  /^(?:add|bake|beat|blend|boil|bring|chill|combine|cook|cover|cream together|cut|divide|drain|fold|fry|heat|knead|leave|let|melt|mix|place|pour|preheat|refrigerate|remove|rest|roast|roll|serve|set|sift|simmer|slice|spread|stir|transfer|use|warm|whisk)\b/i;

function metadata(
  recipe: Recipe,
  line: string,
): "set" | "unresolved" | undefined {
  const match = line.match(/^([^:]{1,20}):\s*(.+)$/);
  if (!match) return;
  const key = match[1].trim().toLowerCase();
  const value = match[2].trim();
  switch (key) {
    case "title":
    case "name":
      if (recipe.name) return "unresolved";
      recipe.name = value;
      break;
    case "description":
      if (recipe.description) return "unresolved";
      recipe.description = value;
      break;
    case "author":
      if (recipe.source?.author) return "unresolved";
      (recipe.source ??= {}).author = value;
      break;
    case "source":
      if (recipe.source?.url || !/^https?:\/\//.test(value))
        return "unresolved";
      (recipe.source ??= {}).url = value;
      break;
    case "tags":
      recipe.tags = normalizeTags([
        ...(recipe.tags ?? []),
        ...value.split(/[,;]/),
      ]);
      break;
    case "category":
      if (!categories.includes(value.toLowerCase())) return "unresolved";
      recipe.category = value.toLowerCase();
      break;
    case "note":
    case "notes":
      recipe.notes!.push(value);
      break;
    case "yield":
    case "makes":
    case "serves": {
      const match = value.match(/^(\d+(?:\.\d+)?(?:\s*[-–—]\s*\d+)?)\s*(.*)$/);
      if (!match || recipe.yield) return "unresolved";
      const q = quantity(match[1]);
      if (!q || /\d/.test(match[2])) return "unresolved";
      recipe.yield = {
        quantity: q,
        unit: match[2] || (key === "serves" ? "servings" : null),
        display_quantity: match[1],
      };
      break;
    }
    default: {
      const phase = key.match(/^(prep|rest|cook|total)(?: time)?$/)?.[1] as
        Phase | undefined;
      if (!phase) return "unresolved";
      const duration = seconds(value);
      const field = (phase + "_minutes") as keyof NonNullable<Recipe["timing"]>;
      if (!duration || duration % 60 || recipe.timing?.[field])
        return "unresolved";
      (recipe.timing ??= {})[field] = duration / 60;
    }
  }
  return "set";
}

export function parseText(originalText: string): AdapterResult {
  const lines = originalText.split(/\r\n?|\n/);
  if (lines.length > 1200 || lines.some((line) => line.length > 4000)) {
    throw Error("Use at most 1,200 lines and 4,000 characters per line.");
  }
  const recipe = emptyRecipe();
  const groups: Group[] = recipe.ingredients!;
  const steps: Step[] = recipe.instructions!;
  const warnings: string[] = [];
  const unresolvedLines: Unresolved[] = [];
  let mode: "start" | "ingredients" | "steps" | "notes" = "start";
  let titleCandidate = true;
  let explicitCategory = false;
  for (const [index, raw] of lines.entries()) {
    const text = raw.trim();
    if (!text) continue;
    const unresolved = (reason: string) => {
      unresolvedLines.push({
        line: index + 1,
        text: raw,
        reason,
        group: Math.max(0, groups.length - 1),
        item: groups.at(-1)?.items.length ?? 0,
        step: steps.length,
      });
    };
    const canBeTitle = titleCandidate;
    titleCandidate = false;
    if (heading.test(text)) {
      mode = "ingredients";
      continue;
    }
    if (directions.test(text)) {
      mode = "steps";
      continue;
    }
    if (/^notes?:?$/i.test(text)) {
      mode = "notes";
      continue;
    }
    if (mode === "notes") {
      recipe.notes!.push(text);
      continue;
    }
    const numberedStep = text.match(numbered);
    if (numberedStep || mode === "steps") {
      mode = "steps";
      steps.push(step(numberedStep?.[1] ?? text.replace(/^[-*•]\s+/, "")));
      continue;
    }
    const field = metadata(recipe, text);
    if (field) {
      if (field === "unresolved") unresolved("Check this field.");
      else if (/^category:/i.test(text)) explicitCategory = true;
      continue;
    }
    if (
      /^.{1,120}:$/.test(text) ||
      (mode === "ingredients" && groupTitle.test(text))
    ) {
      mode = "ingredients";
      groups.push({ group: text.replace(/:$/, "").trim(), items: [] });
      continue;
    }
    const found = ingredient(text, mode === "ingredients");
    if (found) {
      mode = "ingredients";
      if (!groups.length) groups.push({ group: "Ingredients", items: [] });
      groups.at(-1)!.items.push(found);
      continue;
    }
    if (mode === "ingredients" && instructionVerb.test(text)) {
      mode = "steps";
      steps.push(step(text));
      continue;
    }
    if (
      canBeTitle &&
      !recipe.name &&
      !/^\d+[/.–-]/.test(text) &&
      text.length <= 160
    ) {
      recipe.name = text;
    } else {
      unresolved("Choose where this line belongs.");
    }
  }
  recipe.id = slug(recipe.name || "");
  if (!explicitCategory)
    warnings.push("Choose a category. Other is selected for now.");
  if (groups.some((g) => g.items.some((i) => i.quantity === null)))
    warnings.push(
      "Check ingredients with no amount. Leave unknown quantities blank.",
    );
  if (
    steps.some(
      (s) =>
        !s.timer_seconds &&
        /\d\s*(?:minutes?|hours?|seconds?|mins?|hrs?)\b/i.test(s.text),
    )
  ) {
    warnings.push(
      "Some times are ranges or ambiguous. They remain in the instruction text.",
    );
  }
  if (!steps.length || !groups.length || groups.some((g) => !g.items.length)) {
    warnings.push(
      "Add the missing ingredients or instructions, or keep this as a draft.",
    );
  }
  return { recipe, originalText, warnings, unresolvedLines };
}
