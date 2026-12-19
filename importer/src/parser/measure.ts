import type { Ingredient, Quantity } from "../types";

const fractions: Record<string, number> = {
  "½": 1 / 2,
  "¼": 1 / 4,
  "¾": 3 / 4,
  "⅓": 1 / 3,
  "⅔": 2 / 3,
  "⅛": 1 / 8,
  "⅜": 3 / 8,
  "⅝": 5 / 8,
  "⅞": 7 / 8,
  "⅕": 1 / 5,
  "⅖": 2 / 5,
  "⅗": 3 / 5,
  "⅘": 4 / 5,
  "⅙": 1 / 6,
  "⅚": 5 / 6,
  "⅐": 1 / 7,
  "⅑": 1 / 9,
  "⅒": 1 / 10,
};
const fractionChars = Object.keys(fractions).join("");
const single =
  "(?:(?:\\d+[ -])?\\d+[/⁄]\\d+|(?:\\d+\\s*)?[" +
  fractionChars +
  "]|\\d*\\.\\d+|\\d+)";
const amount = "(" + single + "(?:\\s*(?:[-–—]|to)\\s*" + single + ")?)";
const leading = new RegExp("^" + amount + "(.*)$", "i");
const whole = new RegExp("^" + amount + "$", "i");

function numeric(text: string) {
  const unicode = fractions[text.slice(-1)];
  if (unicode) return Number(text.slice(0, -1).trim()) + unicode;
  const fraction = text.match(/^(?:(\d+)[ -])?(\d+)[/⁄](\d+)$/);
  if (fraction)
    return Number(fraction[1] || 0) + Number(fraction[2]) / Number(fraction[3]);
  return Number(text);
}

/** null means deliberately unspecified, undefined means invalid input. */
export function quantity(text: string): Quantity | undefined {
  const normalized = text.trim().replace(/\s+/g, " ");
  if (!normalized) return null;
  if (normalized.length > 120 || !whole.test(normalized)) return undefined;
  const endpoints = normalized
    .replace(/^(\d+)-(\d+[/⁄]\d+)$/, "$1 $2")
    .split(/\s*(?:[-–—]|to)\s*/i)
    .map(numeric);
  if (endpoints.some((value) => !(value > 0 && value <= 1e9))) return undefined;
  if (endpoints.length === 1) return endpoints[0];
  const [min, max] = endpoints;
  if (endpoints.length !== 2 || min > max) return undefined;
  return { min, max };
}

const aliases: Record<string, string[]> = {
  g: ["g", "gram", "grams", "gm", "gms"],
  kg: ["kg", "kilogram", "kilograms"],
  mg: ["mg", "milligram", "milligrams"],
  ml: ["ml", "milliliter", "milliliters", "millilitre", "millilitres"],
  l: ["l", "liter", "liters", "litre", "litres"],
  cup: ["cup", "cups", "c"],
  tsp: ["tsp", "teaspoon", "teaspoons", "tsps"],
  tbsp: ["tbsp", "tablespoon", "tablespoons", "tbs", "tbsps"],
  oz: ["oz", "ounce", "ounces"],
  "fl oz": ["fl oz", "fluid ounce", "fluid ounces"],
  lb: ["lb", "lbs", "pound", "pounds"],
  stick: ["stick", "sticks"],
  clove: ["clove", "cloves"],
  pinch: ["pinch", "pinches"],
  can: ["can", "cans"],
  package: ["package", "packages", "pkg"],
  bunch: ["bunch", "bunches"],
  pint: ["pt", "pint", "pints"],
  quart: ["qt", "quart", "quarts"],
  gallon: ["gal", "gallon", "gallons"],
  slice: ["slice", "slices"],
  sprig: ["sprig", "sprigs"],
};
const units = new Map(
  Object.entries(aliases).flatMap(([canonical, names]) =>
    names.map((name) => [name, canonical] as const),
  ),
);
const unitPrefix = new RegExp(
  "^(" +
    [...units.keys()].sort((a, b) => b.length - a.length).join("|") +
    ")\\.?(?:\\s+|$)",
  "i",
);

function measure(text: string) {
  const match = text.match(leading);
  if (!match) return;
  const display = match[1];
  const q = quantity(display);
  if (q == null) return;
  let name = match[2].trim();
  const unitMatch = name.match(unitPrefix);
  if (!unitMatch && match[2] && !/^\s/.test(match[2])) return;
  if (unitMatch) name = name.slice(unitMatch[0].length).replace(/^of\s+/i, "");
  if (/^[.⁄/–—+-]|\d+[/⁄]0\b|^to\s+\d/i.test(name)) return;
  return {
    quantity: q,
    display_quantity: display,
    unit: unitMatch ? units.get(unitMatch[1].toLowerCase())! : null,
    name,
  };
}

export function ingredient(
  text: string,
  inGroup = false,
): Ingredient | undefined {
  const original = text.trim().replace(/^[-*•]\s+/, "");
  if (!original || original.length > 1000) return;
  const optional = /(?:,\s*|\s+|\s*\()optional\)?$/i;
  const qualifier = /(?:,\s*|\s+)(to taste|as needed|as desired|for garnish)$/i;
  const clean = original.replace(optional, "");
  const options = {
    original,
    ...(optional.test(original) ? { optional: true } : {}),
    ...(qualifier.test(clean) ? { qualifier: clean.match(qualifier)![1] } : {}),
  };
  const core = clean.replace(qualifier, "").trim();
  const reverse = core.match(/^(.+?)\s+(?:—|–|-)\s+(.+)$/);
  if (reverse) {
    const found = measure(reverse[2]);
    if (found && !found.name) return { ...options, ...found, name: reverse[1] };
  }
  const found = measure(core);
  if (found && found.name && /\p{L}/u.test(found.name))
    return { ...options, ...found };
  // Do not swallow a malformed amount or prose as a quantity-less ingredient.
  if (
    !/^\p{L}[\p{L}\p{M}'’ -]{0,80}$/u.test(core) ||
    core.split(/\s+/).length > 5
  )
    return;
  if (
    !options.qualifier &&
    !options.optional &&
    (!inGroup || core.split(/\s+/).length > 3)
  )
    return;
  if (
    /^(?:nan|infinity|a|some|about|roughly|maybe|unknown|few|one|two|three|add|bake|mix|place|stir|cook|let|then)\b/i.test(
      core,
    )
  )
    return;
  return { name: core, quantity: null, unit: null, ...options };
}
