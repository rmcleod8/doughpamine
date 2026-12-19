import schema from "../../../schemas/recipe.v1.schema.json";
import type { Ingredient, Measure, Recipe } from "../types";

export const categories = schema.properties.category.enum;
export const slugPattern = new RegExp(schema.definitions.slug.pattern);

export function slug(name: string) {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 80)
    .replace(/^-|-$/g, "");
}
export function normalizeTags(tags: string[]) {
  return [
    ...new Set(
      tags
        .map((tag) => tag.trim().toLowerCase().replace(/\s+/g, " "))
        .filter(Boolean),
    ),
  ];
}
export function emptyRecipe(): Recipe {
  return {
    schema_version: 1,
    id: "",
    name: "",
    status: "published",
    category: "other",
    tags: [],
    ingredients: [],
    instructions: [],
    notes: [],
  };
}
export function amountText(item: Measure) {
  const q = item.quantity;
  return (
    item.display_quantity ??
    (q == null ? "" : typeof q === "number" ? String(q) : q.min + "–" + q.max)
  );
}
export function ingredientLine(item: Ingredient) {
  const details = [];
  if (item.optional && !/optional/i.test(item.original))
    details.push("optional");
  if (
    item.qualifier &&
    !item.original.toLowerCase().includes(item.qualifier.toLowerCase())
  ) {
    details.push(item.qualifier);
  }
  if (item.substitutions?.length)
    details.push("or " + item.substitutions.join(" or "));
  return (
    item.original + (details.length ? " (" + details.join(", ") + ")" : "")
  );
}
