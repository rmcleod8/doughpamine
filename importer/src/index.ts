import { cleanScanText } from "./ocr/cleanup";
import { setupScanner } from "./ocr/scanner";
import { submission } from "./submission";
import { adapt, inputFormat, type Format } from "./adapters";
import { emptyRecipe, ingredientLine, slugPattern, amountText } from "./mapper";
import { resolve, type Choice } from "./mapper/resolve";
import { bytes, maxBytes, validated } from "./validator";
import { edit } from "./editor";
import {
  el,
  box,
  byId,
  button,
  copy,
  details,
  fail,
  field,
  select,
  stage,
} from "./dom";
import type { AdapterResult } from "./types";
import { phases } from "./types";

const original = byId<HTMLTextAreaElement>("original");
const format = byId<HTMLSelectElement>("format");
if (new URLSearchParams(location.search).get("auth") === "denied") {
  const message = byId("error");
  message.textContent =
    "That GitHub account is not authorized to submit recipes. Contact the cookbook owner.";
  message.hidden = false;
}
let current: AdapterResult | undefined;
let lastFormat = "";
let revision: string | undefined;

function back() {
  stage("paste", "Add a recipe");
  original.focus();
}
function showEditor() {
  edit(current!, !!revision, back, showPreview);
}
function checkLines() {
  const result = current!;
  if (!result.unresolvedLines.length) return showEditor();
  const queue = byId("resolve");
  const choices: Choice[] = [];
  const lines = result.unresolvedLines.map((line, i) => {
    const pick = select(
      "Line " + line.line + " · " + line.reason,
      [
        ["", "Choose a destination"],
        ["ingredient", "Ingredient"],
        ["instruction", "Instruction"],
        ["note", "Note"],
        ["omit", "Leave out of recipe"],
      ],
      "",
      (v) => (choices[i] = v as Choice),
    );
    pick.control.required = true;
    return box(
      "edit-section",
      el("p", "original-text", line.text),
      pick.wrapper,
    );
  });
  const next = button(
    "Continue to review →",
    () => {
      const empty = queue.querySelector<HTMLSelectElement>(":invalid");
      if (empty) {
        empty.reportValidity();
        return;
      }
      resolve(result, choices);
      showEditor();
    },
    "accent",
  );
  queue.replaceChildren(
    el(
      "p",
      "lead",
      "These lines need your help. Choose where each one belongs before reviewing the full recipe.",
    ),
    ...lines,
    box("between", button("← Back to paste", back, "plain"), next),
  );
  stage("resolve", "Check these lines");
}
function start(blank: boolean) {
  try {
    if (blank) {
      current = {
        recipe: emptyRecipe(),
        originalText: "",
        warnings: [],
        unresolvedLines: [],
      };
    } else if (
      !current ||
      original.value !== current.originalText ||
      format.value !== lastFormat
    ) {
      current = adapt(original.value, format.value as Format);
    }
    lastFormat = format.value;
    checkLines();
  } catch (error) {
    fail((error as Error).message);
  }
}
function showPreview(yaml: string) {
  const recipe = current!.recipe;
  const preview = byId("preview");
  const card = box("edit-section preview");
  card.append(
    el("span", "eyebrow", recipe.category + " · " + recipe.status),
    el("h2", "", recipe.name || recipe.id),
  );
  if (recipe.description) card.append(el("p", "prose", recipe.description));
  if (recipe.tags?.length)
    card.append(el("p", "hint", recipe.tags.map((t) => "#" + t).join("  ")));
  if (recipe.yield && amountText(recipe.yield)) {
    card.append(
      el(
        "p",
        "",
        "Makes " + amountText(recipe.yield) + " " + (recipe.yield.unit ?? ""),
      ),
    );
  }
  for (const phase of phases) {
    const time =
      recipe.timing?.[(phase + "_minutes") as keyof typeof recipe.timing];
    if (time)
      card.append(
        el(
          "p",
          "",
          phase[0].toUpperCase() + phase.slice(1) + " · " + time + " min",
        ),
      );
  }
  for (const group of recipe.ingredients ?? []) {
    const items = el("ul", "ingredients");
    items.append(...group.items.map((i) => el("li", "", ingredientLine(i))));
    card.append(el("h3", "", group.group), items);
  }
  if (recipe.instructions?.length) {
    const steps = el("ol", "steps");
    for (const s of recipe.instructions) {
      const li = el("li");
      li.append(el("span", "step-text", s.text));
      steps.append(li);
    }
    card.append(el("h3", "", "Instructions"), steps);
  }
  if (recipe.notes?.length)
    card.append(
      el("h3", "", "Notes"),
      ...recipe.notes.map((note) => el("p", "prose", note)),
    );
  if (recipe.source?.author || recipe.source?.url)
    card.append(
      el(
        "p",
        "hint",
        [recipe.source.author, recipe.source.url].filter(Boolean).join(" · "),
      ),
    );
  const status = el("p", "hint");
  status.setAttribute("role", "status");
  const download = button("Download YAML", () => {
    const link = el("a");
    const url = URL.createObjectURL(
      new Blob([yaml], { type: "application/yaml;charset=utf-8" }),
    );
    link.href = url;
    link.download = recipe.id + ".yaml";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  });
  const source = field("Recipe YAML", yaml, () => {}, {
    area: 12,
    readOnly: true,
  });
  const local = box(
    "edit-section",
    el("h2", "", "Save a copy"),
    box(
      "actions",
      button("Copy YAML", () => copy(yaml, status)),
      download,
    ),
    status,
    details("View YAML", source.wrapper),
  );
  preview.replaceChildren(
    button(
      "← Back to review",
      () => stage("review", revision ? "Edit recipe" : "Review recipe"),
      "plain",
    ),
    card,
    submission(
      byId("importer").dataset.repository!,
      recipe,
      revision,
      current!.originalText,
    ),
    local,
  );
  stage("preview", "Recipe preview");
}

async function loadEdit(id: string) {
  const base = document.documentElement.dataset.base!;
  byId("paste").hidden = true;
  const label = byId("importer").querySelector("h1")!;
  label.textContent = "Loading recipe…";
  try {
    if (!slugPattern.test(id) || id.length > 80) throw Error();
    const response = await fetch(base + "recipes/" + id + "/recipe.json", {
      cache: "no-store",
    });
    if (!response.ok) throw Error();
    const data = await response.json();
    const recipe = validated(data.recipe);
    if (recipe.id !== id || !/^[a-f0-9]{64}$/.test(data.revision))
      throw Error();
    revision = data.revision;
    current = { recipe, originalText: "", warnings: [], unresolvedLines: [] };
    showEditor();
  } catch {
    label.textContent = "Edit recipe";
    fail(
      "Could not load this recipe. Return to the cookbook and reopen the latest recipe to edit it.",
    );
    const link = el("a", "button", "Return to cookbook");
    link.href = base;
    byId("importer").append(link);
  }
}

byId("parse").addEventListener("click", () => start(false));
byId("blank").addEventListener("click", () => start(true));
original.addEventListener("input", () => {
  byId("size").textContent =
    (bytes(original.value) / 1024).toFixed(1) + " of 128 KiB";
});

const importOptions = document.querySelectorAll<HTMLButtonElement>(
  ".import-options button",
);
for (const option of importOptions) {
  option.addEventListener("click", () => {
    const opening = option.getAttribute("aria-expanded") === "false";
    for (const other of importOptions) {
      const expanded = other === option && opening;
      other.setAttribute("aria-expanded", String(expanded));
      byId(other.getAttribute("aria-controls")!).hidden = !expanded;
    }
  });
}
const undoCleanup = byId<HTMLButtonElement>("undo-clean");
let beforeCleanup = "";
original.addEventListener("input", () => {
  beforeCleanup = "";
  undoCleanup.hidden = true;
  byId("clean-status").textContent = "";
});
byId("clean-paste").addEventListener("click", () => {
  const previous = original.value;
  if (bytes(previous) > maxBytes) {
    byId("clean-status").textContent =
      "Shorten or split the text to fit 128 KiB.";
    return;
  }
  if (inputFormat(previous, format.value as Format) !== "text") {
    byId("clean-status").textContent = "Choose plain text to clean up a scan.";
    return;
  }
  const cleaned = cleanScanText(previous);
  if (cleaned === previous) {
    byId("clean-status").textContent = previous
      ? "No formatting changes needed."
      : "Paste the recipe text first.";
    return;
  }
  original.value = cleaned;
  original.dispatchEvent(new Event("input", { bubbles: true }));
  beforeCleanup = previous;
  undoCleanup.hidden = false;
  byId("clean-status").textContent = "Scan formatting cleaned up.";
});
undoCleanup.addEventListener("click", () => {
  original.value = beforeCleanup;
  original.dispatchEvent(new Event("input", { bubbles: true }));
  original.focus();
});
setupScanner((text) => {
  if (byId("paste").hidden) return false;
  if (
    (original.value.trim() || current) &&
    !window.confirm("Replace the recipe text already in the form?")
  )
    return false;
  original.value = text;
  format.value = "text";
  original.dispatchEvent(new Event("input", { bubbles: true }));

  original.focus();
  return true;
});
const editId = new URLSearchParams(location.search).get("edit");
if (editId !== null) void loadEdit(editId);
