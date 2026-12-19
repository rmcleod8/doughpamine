import validateSchema from "../../../.build/validator.cjs";
import type { Recipe } from "../types";
import { normalizeTags } from "../mapper";

export const maxBytes = 128 * 1024;
export const bytes = (text: string) => new TextEncoder().encode(text).length;

export function checkTree(root: unknown) {
  let count = 0;
  function check(value: unknown, depth: number) {
    if (++count > 12000 || depth > 24)
      throw Error("Input exceeds the structure limit.");
    if (
      typeof value === "string" &&
      /[\x00-\x08\x0b\x0c\x0e-\x1f\ud800-\udfff]/u.test(value)
    )
      throw Error("Invalid text character.");
    if (
      typeof value === "number" &&
      (!Number.isFinite(value) || Math.abs(value) > Number.MAX_SAFE_INTEGER)
    )
      throw Error("Unsafe number.");
    if (value !== null && typeof value === "object") {
      for (const [key, child] of Object.entries(value)) {
        if (["__proto__", "constructor", "prototype", "<<"].includes(key))
          throw Error("Invalid property name.");
        check(child, depth + 1);
      }
    }
  }
  check(root, 0);
}

export function errors(data: unknown): string[] {
  try {
    checkTree(data);
    if (bytes(JSON.stringify(data)) > maxBytes)
      return ["The recipe exceeds 128 KiB."];
  } catch (e) {
    return [(e as Error).message];
  }
  if (!validateSchema(data)) {
    const messages = (validateSchema.errors ?? [])
      .filter((e) => e.keyword !== "if")
      .map((error) => {
        const path =
          error.instancePath.slice(1).replaceAll("/", " · ") || "Recipe";
        return path + " " + (error.message ?? "is invalid") + ".";
      });
    return [...new Set(messages)].slice(0, 12);
  }
  const recipe = data as Recipe;
  const problems: string[] = [];
  if (
    recipe.tags &&
    JSON.stringify(recipe.tags) !== JSON.stringify(normalizeTags(recipe.tags))
  )
    problems.push("Use distinct lowercase tags with single spaces.");
  if (
    recipe.source?.original_ref &&
    recipe.source.original_ref !== "sources/" + recipe.id + ".txt"
  )
    problems.push("The source text must use the recipe ID.");
  if (recipe.source?.url) {
    try {
      const url = new URL(recipe.source.url);
      if (!url.hostname || url.port === "0") throw Error();
    } catch {
      problems.push("Check the source URL.");
    }
  }
  const measures = [
    ...(recipe.ingredients ?? []).flatMap((g) => g.items),
    recipe.yield,
  ];
  for (const item of measures) {
    const q = item?.quantity;
    if (q && typeof q === "object" && q.min > q.max)
      problems.push("The minimum amount exceeds the maximum.");
  }
  return problems;
}

export function validated(raw: unknown): Recipe {
  const problems = errors(raw);
  if (problems.length) throw Error(problems.join(" "));
  return raw as Recipe;
}
