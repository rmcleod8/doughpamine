import type { AdapterResult, Ingredient, Measure, Recipe, Step } from "./types";
import { phases } from "./types";
import { amountText, categories, normalizeTags, slug } from "./mapper";
import { ingredient, quantity } from "./parser/measure";
import { step } from "./parser/steps";
import { asYaml } from "./serializer";
import {
  box,
  button,
  byId,
  check,
  details,
  el,
  fail,
  field,
  notice,
  select,
  stage,
} from "./dom";

function amountFields(item: Measure, label: string) {
  const amount = field(
    label + " amount",
    amountText(item),
    (value) => {
      const q = quantity(value);
      amount.control.setCustomValidity(
        q === undefined
          ? "Use a positive amount, fraction, or range, or leave it blank."
          : "",
      );
      item.quantity = q ?? null;
      if (value.trim()) item.display_quantity = value.trim();
      else delete item.display_quantity;
    },
    { placeholder: "½, 1–2, or blank" },
  );
  const unit = field(
    label + " unit",
    item.unit,
    (value) => (item.unit = value || null),
    { placeholder: "Optional" },
  );
  return box("pair", amount.wrapper, unit.wrapper);
}

function itemFields(item: Ingredient, index: number) {
  const body = box("subfields");
  const label = "Ingredient " + (index + 1);
  const summary = details("Amounts & details", body);
  const caption = el("span", "parsed");
  const line = field(label + " as written", item.original, (text) => {
    const updated = ingredient(text, true);
    const previousSubs = item.substitutions;
    const previousOptional = item.optional;
    for (const key of ["display_quantity", "qualifier", "optional"] as const)
      delete item[key];
    Object.assign(
      item,
      updated ?? { name: text.trim(), quantity: null, unit: null },
      { original: text },
    );
    if (previousSubs) item.substitutions = previousSubs;
    if (previousOptional && !updated?.optional) item.optional = true;
    display();
  });
  function summarize() {
    caption.textContent = [amountText(item), item.unit, item.name]
      .filter(Boolean)
      .join(" · ");
    if (item.quantity === null)
      caption.textContent = "No amount · " + (item.name || "Check this line");
  }
  function display() {
    body.replaceChildren(
      el(
        "p",
        "hint",
        "The line above appears in print and cooking mode. Changing it reads the amount again. Correct the structured details here if needed.",
      ),
      amountFields(item, label),
      field(label + " name", item.name, (v) => (item.name = v)).wrapper,
      field(
        "Qualifier",
        item.qualifier,
        (v) => {
          if (v) item.qualifier = v;
          else delete item.qualifier;
        },
        { placeholder: "e.g. to taste" },
      ).wrapper,
      field(
        "Substitutions, one per line",
        item.substitutions?.join("\n"),
        (v) => {
          const subs = v.split("\n").filter((s) => s.trim());
          if (subs.length) item.substitutions = subs;
          else delete item.substitutions;
        },
        { area: 2 },
      ).wrapper,
      check("Optional", !!item.optional, (v) => {
        item.optional = v;
      }),
    );
    summarize();
  }
  body.addEventListener("input", summarize);
  display();
  return box("row-fields", line.wrapper, caption, summary);
}

function stepFields(item: Step, index: number) {
  const area = box("subfields");
  const label = "Step " + (index + 1);
  const text = field(
    label,
    item.text,
    (value) => {
      const updated = step(value);
      delete item.timer_seconds;
      delete item.temperature;
      Object.assign(item, updated);
      display();
    },
    { area: 2 },
  );
  const more = details("Timer & temperature", area);
  const caption = el("span", "parsed");
  function summarize() {
    caption.textContent = [
      item.timer_seconds ? item.timer_seconds + " sec" : "",
      item.temperature
        ? item.temperature.value + "°" + item.temperature.unit
        : "",
    ]
      .filter(Boolean)
      .join(" · ");
  }
  function display() {
    let scale = item.temperature?.unit ?? "F";
    area.replaceChildren(
      el(
        "p",
        "hint",
        "Only set a timer for an exact duration. Editing a step rechecks its text. Keep all cooking details in the step itself.",
      ),
      field(
        "Timer in seconds",
        item.timer_seconds,
        (v) => {
          if (v.trim()) item.timer_seconds = Number(v);
          else delete item.timer_seconds;
        },
        { mode: "numeric" },
      ).wrapper,
      box(
        "pair",
        field(
          "Temperature",
          item.temperature?.value,
          (v) => {
            if (v.trim()) item.temperature = { value: Number(v), unit: scale };
            else delete item.temperature;
          },
          { mode: "decimal" },
        ).wrapper,
        select(
          "Scale",
          [
            ["F", "°F"],
            ["C", "°C"],
          ],
          scale,
          (v) => {
            scale = v as "F" | "C";
            if (item.temperature) item.temperature.unit = scale;
          },
        ).wrapper,
      ),
    );
    summarize();
  }
  area.addEventListener("input", summarize);
  area.addEventListener("change", summarize);
  display();
  return box("row-fields", text.wrapper, caption, more);
}

/** Mutate one list at a time and return focus to the affected row. */
function rows<T>(
  items: T[],
  label: string,
  create: () => T,
  render: (item: T, i: number) => HTMLElement,
) {
  const list = box("edit-list");
  const add = button(
    "+ Add " + label,
    () => {
      items.push(create());
      refresh(items.length - 1);
    },
    "add",
  );
  function refresh(focus?: number) {
    const next = items.map((item, i) => {
      function move(delta: number) {
        const destination = i + delta;
        [items[i], items[destination]] = [items[destination], items[i]];
        refresh(destination);
      }
      const up = button(
        "↑",
        () => move(-1),
        "plain",
        "Move " + label + " " + (i + 1) + " up",
      );
      const down = button(
        "↓",
        () => move(1),
        "plain",
        "Move " + label + " " + (i + 1) + " down",
      );
      up.disabled = i === 0;
      down.disabled = i === items.length - 1;
      const remove = button(
        "Remove",
        () => {
          items.splice(i, 1);
          refresh(Math.min(i, items.length - 1));
        },
        "plain remove",
        "Remove " + label + " " + (i + 1),
      );
      return box(
        "edit-row " + label,
        render(item, i),
        box("row-actions", up, down, remove),
      );
    });
    list.replaceChildren(...next, add);
    if (focus !== undefined)
      (
        next[focus]?.querySelector<HTMLElement>("input,textarea") ?? add
      ).focus();
  }
  refresh();
  return list;
}

function basic(recipe: Recipe, updating: boolean) {
  let auto = !updating && (!recipe.id || recipe.id === slug(recipe.name ?? ""));
  const id = field(
    "Recipe ID",
    recipe.id,
    (value) => {
      auto = false;
      recipe.id = value;
    },
    { readOnly: updating },
  );
  const name = field("Recipe name", recipe.name, (value) => {
    recipe.name = value;
    if (auto) id.control.value = recipe.id = slug(value);
  });
  const category = select(
    "Category",
    categories.map((cat) => [cat, cat[0].toUpperCase() + cat.slice(1)]),
    recipe.category,
    (v) => (recipe.category = v),
  );
  const status = select(
    "After merge",
    [
      ["published", "Publish"],
      ["draft", "Keep as draft"],
    ],
    recipe.status,
    (v) => (recipe.status = v as Recipe["status"]),
  );
  const tags = field(
    "Tags, separated by commas",
    recipe.tags?.join(", "),
    (value) => (recipe.tags = normalizeTags(value.split(","))),
  );
  const description = field(
    "Description",
    recipe.description,
    (v) => {
      if (v) recipe.description = v;
      else delete recipe.description;
    },
    { area: 2 },
  );
  return box(
    "edit-section",
    name.wrapper,
    box("pair", category.wrapper, status.wrapper),
    tags.wrapper,
    description.wrapper,
    id.wrapper,
    el(
      "p",
      "hint",
      updating
        ? "This ID keeps the published link stable."
        : "Use lowercase letters, digits and hyphens. This becomes the recipe link.",
    ),
  );
}

function optionalFields(recipe: Recipe) {
  const values = recipe.yield ?? { quantity: null, unit: null };
  const yieldFields = amountFields(values, "Yield");
  yieldFields.addEventListener("input", () => {
    if (values.quantity != null || values.unit || values.display_quantity)
      recipe.yield = values;
    else delete recipe.yield;
  });
  const times = phases.map((phase) => {
    const key = (phase + "_minutes") as keyof NonNullable<Recipe["timing"]>;
    return field(
      phase[0].toUpperCase() + phase.slice(1) + " (min)",
      recipe.timing?.[key],
      (value) =>
        ((recipe.timing ??= {})[key] = value.trim() ? Number(value) : null),
      { mode: "numeric" },
    ).wrapper;
  });
  const author = field(
    "Author",
    recipe.source?.author,
    (v) => ((recipe.source ??= {}).author = v || null),
  );
  const url = field(
    "Source URL",
    recipe.source?.url,
    (v) => ((recipe.source ??= {}).url = v || null),
  );
  const type = field("Source type", recipe.source?.type, (v) => {
    if (v) (recipe.source ??= {}).type = v;
    else if (recipe.source) delete recipe.source.type;
  });
  const image = field(
    "Existing image path",
    recipe.image,
    (v) => (recipe.image = v || null),
    { placeholder: "images/example.jpg" },
  );
  const more = details(
    "Yield, times & source",
    box(
      "subfields",
      el(
        "p",
        "hint",
        "Leave unknown values blank. Keep ranges in the instructions.",
      ),
      yieldFields,
      box("pair", ...times),
      author.wrapper,
      url.wrapper,
      type.wrapper,
      image.wrapper,
    ),
  );
  more.open = !!(
    recipe.yield ||
    recipe.timing ||
    recipe.source?.author ||
    recipe.source?.url ||
    recipe.image
  );
  return more;
}

export function edit(
  result: AdapterResult,
  updating: boolean,
  goBack: () => void,
  preview: (yaml: string) => void,
) {
  const recipe = result.recipe;
  const review = byId("review");
  review.replaceChildren();
  if (result.warnings.length) review.append(notice(result.warnings));
  if (result.originalText)
    review.append(
      details(
        "Original input",
        el("pre", "original-text", result.originalText),
      ),
    );
  const groups = rows(
    (recipe.ingredients ??= []),
    "group",
    () => ({ group: "Ingredients", items: [] }),
    (group, index) =>
      box(
        "group-fields",
        field("Group " + (index + 1), group.group, (v) => (group.group = v))
          .wrapper,
        rows(
          group.items,
          "ingredient",
          () => ({ name: "", quantity: null, unit: null, original: "" }),
          itemFields,
        ),
      ),
  );
  const steps = rows(
    (recipe.instructions ??= []),
    "step",
    () => ({ text: "" }),
    stepFields,
  );
  const notes = recipe.notes ?? [];
  const noteRows = rows(
    notes,
    "note",
    () => "",
    (note, i) =>
      field("Note " + (i + 1), note, (v) => (notes[i] = v), { area: 2 })
        .wrapper,
  );
  function next() {
    const invalid = review.querySelector<HTMLInputElement>(":invalid");
    if (invalid) {
      invalid.closest("details")?.setAttribute("open", "");
      invalid.reportValidity();
      return;
    }
    try {
      if (notes.length || recipe.notes) recipe.notes = notes;
      preview(asYaml(recipe));
    } catch (e) {
      fail((e as Error).message);
    }
  }
  const actions = box("between");
  if (!updating) actions.append(button("← Back to paste", goBack, "plain"));
  actions.append(button("Preview recipe →", next, "accent"));
  review.append(
    basic(recipe, updating),
    optionalFields(recipe),
    box("edit-section", el("h2", "", "Ingredients"), groups),
    box("edit-section", el("h2", "", "Instructions"), steps),
    box("edit-section", el("h2", "", "Notes"), noteRows),
    actions,
  );
  stage("review", updating ? "Edit recipe" : "Review recipe");
}
