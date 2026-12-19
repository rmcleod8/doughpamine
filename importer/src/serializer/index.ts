import { stringify } from "yaml";
import type { Recipe } from "../types";
import { bytes, maxBytes, validated } from "../validator";

export function asYaml(recipe: Recipe) {
  const yaml = stringify(validated(recipe), {
    lineWidth: 0,
    defaultStringType: "QUOTE_DOUBLE",
    defaultKeyType: "PLAIN",
  });
  if (bytes(yaml) > maxBytes)
    throw Error("The YAML exceeds 128 KiB. Shorten the recipe before saving.");
  return yaml;
}
