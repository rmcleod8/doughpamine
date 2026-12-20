const key = "doughpamine-shopping-v1";
const state = load() || {
  recipes: {},
  checked: {},
  manual: [],
  pantry: [],
  epoch: 0,
};
const picker = document.getElementById("recipe-picker");
const options = document.getElementById("recipe-options");
const selected = document.getElementById("selected-recipes");
const groups = document.getElementById("shopping-groups");
const empty = document.getElementById("shopping-empty");
const pantryInput = document.getElementById("pantry-items");
const status = document.getElementById("shopping-status");
const recipeData = new Map();
const recipeRequests = new Map();
let recipeIndex = [];
let recipeIndexReady = false;
let pendingLoads = 0;
let indexLoading = false;
let loadGeneration = 0;
let storageWriteFailed = false;
const failedRecipes = new Set();
const exportButtons = ["share-list", "copy-list", "download-list"].map((id) =>
  document.getElementById(id),
);
const retryButton = document.getElementById("retry-load");
for (const button of exportButtons) button.disabled = true;

function load() {
  let raw;
  try {
    raw = localStorage.getItem(key) ?? "{}";
  } catch {
    return null;
  }
  if (raw.length > 200_000) return null;
  try {
    const value = JSON.parse(raw);
    if (!value || typeof value !== "object" || Array.isArray(value))
      return null;
    const recipes = {};
    if (
      value.recipes &&
      typeof value.recipes === "object" &&
      !Array.isArray(value.recipes)
    ) {
      for (const [id, multiplier] of Object.entries(value.recipes)) {
        if (
          /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) &&
          [0.5, 1, 2, 3].includes(multiplier)
        )
          recipes[id] = multiplier;
      }
    }
    const checked = {};
    if (
      value.checked &&
      typeof value.checked === "object" &&
      !Array.isArray(value.checked)
    ) {
      for (const [id, checkedValue] of Object.entries(value.checked))
        if (typeof checkedValue === "boolean") checked[id] = checkedValue;
    }
    const manual = Array.isArray(value.manual)
      ? value.manual
          .filter(
            (item) =>
              item &&
              typeof item.id === "string" &&
              item.id.length <= 100 &&
              typeof item.text === "string" &&
              item.text.trim() &&
              item.text.length <= 160,
          )
          .slice(0, 200)
      : [];
    const pantry = Array.isArray(value.pantry)
      ? value.pantry
          .filter((item) => typeof item === "string" && item.length <= 80)
          .slice(0, 50)
      : [];
    const epoch =
      Number.isSafeInteger(value.epoch) && value.epoch >= 0 ? value.epoch : 0;
    return { recipes, checked, manual, pantry, epoch };
  } catch {
    return null;
  }
}
function save(message = "") {
  try {
    const latest = load();
    if (latest && latest.epoch > state.epoch) {
      loadGeneration++;
      Object.assign(state, latest);
      pantryInput.value = state.pantry.join(", ");
      render();
      updateExportAvailability();
      status.textContent =
        "Another tab cleared this list. The latest list is shown.";
      return;
    }
    const serialized = JSON.stringify(state);
    if (serialized.length > 180_000)
      throw new Error("List storage limit reached");
    localStorage.setItem(key, serialized);
    storageWriteFailed = false;
    window.dispatchEvent(new Event("shopping-list-updated"));
    status.textContent = message;
  } catch {
    storageWriteFailed = true;
    status.textContent = "This browser could not save the list on this device.";
  }
}
function node(tag, text, className) {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  if (className) element.className = className;
  return element;
}
function normalized(value) {
  return String(value || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}
function pantryName(value) {
  const name = normalized(value);
  return { eggs: "egg" }[name] || name;
}
function amount(value) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  return null;
}

const unitInfo = new Map();
function units(names, dimension, factor, canonical) {
  for (const name of names)
    unitInfo.set(name, { dimension, factor, canonical });
}
units(["g", "gram", "grams"], "mass", 1, "g");
units(["kg", "kilogram", "kilograms"], "mass", 1000, "g");
units(["mg", "milligram", "milligrams"], "mass", 0.001, "g");
units(["oz", "ounce", "ounces"], "mass", 28.349523125, "g");
units(["lb", "lbs", "pound", "pounds"], "mass", 453.59237, "g");
units(
  ["ml", "milliliter", "milliliters", "millilitre", "millilitres"],
  "volume",
  1,
  "ml",
);
units(["l", "liter", "liters", "litre", "litres"], "volume", 1000, "ml");
units(["tsp", "teaspoon", "teaspoons"], "volume", 4.92892159375, "ml");
units(["tbsp", "tablespoon", "tablespoons"], "volume", 14.78676478125, "ml");
units(["cup", "cups"], "volume", 236.5882365, "ml");
units(["stick", "sticks"], "count:stick", 1, "stick");

function unitKey(unit) {
  const clean = normalized(unit);
  const info = unitInfo.get(clean);
  return info ? `${info.dimension}:${info.canonical}` : `other:${clean}`;
}
function unitSignature(unit) {
  const info = unitInfo.get(normalized(unit));
  return info
    ? `${info.dimension}:${info.factor}`
    : `other:${normalized(unit)}`;
}
function canonicalAmount(quantity, unit) {
  const value = amount(quantity);
  if (value === null) return null;
  const info = unitInfo.get(normalized(unit));
  return { value: info ? value * info.factor : value, info };
}
function printable(value) {
  if (!Number.isFinite(value)) return "";
  const rounded = Math.round(value * 1_000_000) / 1_000_000;
  if (rounded === 0 && value !== 0) return String(value);
  if (Math.abs(rounded - Math.round(rounded)) < 0.0000005)
    return String(Math.round(rounded));
  return String(rounded).replace(/0+$/, "").replace(/\.$/, "");
}
function shownAmount(value, unit) {
  const info = unitInfo.get(normalized(unit));
  if (!info) return `${printable(value)}${unit ? ` ${unit}` : ""}`.trim();
  let normalizedValue = value;
  let outputUnit = info.canonical;
  if (info.dimension === "mass") {
    if (Math.abs(value) >= 1000) {
      normalizedValue = value / 1000;
      outputUnit = "kg";
    } else if (Math.abs(value) < 1) {
      normalizedValue = value * 1000;
      outputUnit = "mg";
    }
  } else if (info.dimension === "volume") {
    if (Math.abs(value) >= 1000) {
      normalizedValue = value / 1000;
      outputUnit = "l";
    }
  }
  return `${printable(normalizedValue)} ${outputUnit}`;
}
function formatQuantity(quantity, unit, multiplier) {
  if (quantity === null || quantity === undefined) return "";
  if (typeof quantity === "object") {
    const low = amount(quantity.min);
    const high = amount(quantity.max);
    if (low === null || high === null) return "";
    return `${printable(low * multiplier)}–${printable(high * multiplier)}${unit ? ` ${unit}` : ""}`.trim();
  }
  const parts = canonicalAmount(quantity, unit);
  return parts
    ? shownAmount(parts.value * multiplier, parts.info?.canonical || unit)
    : "";
}
function groceryCategory(name) {
  const text = normalized(name);
  if (
    /flour|sugar|baking|yeast|vanilla|extract|cocoa|chocolate|sprinkle|oat|starch|cornmeal|rice|pasta/.test(
      text,
    )
  )
    return "Baking & dry goods";
  if (/\b(milk|cream|butter|cheese|yogurt|egg|eggs)\b/.test(text))
    return "Dairy & eggs";
  if (/chicken|beef|pork|turkey|fish|sausage|bacon/.test(text))
    return "Meat & seafood";
  if (/oil|vinegar|salt|spice|seasoning|mustard|sauce|honey|syrup/.test(text))
    return "Oils, spices & sauces";
  if (
    /tomato|onion|garlic|pepper|potato|herb|lettuce|fruit|lemon|lime|berry|apple|vegetable|avocado|eggplant/.test(
      text,
    )
  )
    return "Produce";
  return "Other groceries";
}
function itemLabel(item) {
  const details = [];
  if (item.qualifier)
    details.push(`source note as written; not scaled: ${item.qualifier}`);
  if (item.optional) details.push("optional");
  if (item.substitutions?.length)
    details.push(`or ${item.substitutions.join(" or ")}`);
  return `${item.name}${details.length ? ` (${details.join(", ")})` : ""}`;
}
function unspecifiedLine(item) {
  const line = item.original || item.name;
  const details = [];
  if (item.qualifier && !normalized(line).includes(normalized(item.qualifier)))
    details.push(item.qualifier);
  if (item.optional && !/\boptional\b/i.test(line)) details.push("optional");
  if (item.substitutions?.length)
    details.push(`or ${item.substitutions.join(" or ")}`);
  return `${line}${details.length ? ` (${details.join(", ")})` : ""}`;
}
function ingredientKey(item) {
  return [
    pantryName(item.name),
    normalized(item.qualifier),
    item.optional ? "optional" : "",
    (item.substitutions || []).map(normalized).join("|"),
  ].join("::");
}
function pantryMatch(item) {
  const name = pantryName(item.name);
  return (state.pantry || []).some(
    (entry) => entry && pantryName(entry) === name,
  );
}
function allIngredients() {
  const aggregate = new Map();
  for (const [recipeId, multiplier] of Object.entries(state.recipes)) {
    const recipe = recipeData.get(recipeId);
    if (!recipe || !Number.isFinite(multiplier) || multiplier <= 0) continue;
    for (const [groupIndex, group] of (recipe.ingredients || []).entries()) {
      for (const [itemIndex, item] of (group.items || []).entries()) {
        if (pantryMatch(item)) continue;
        const id = ingredientKey(item);
        const unit = item.unit || "";
        const quantity =
          typeof item.quantity === "object" && item.quantity !== null
            ? null
            : amount(item.quantity);
        const amountKind =
          item.quantity === null || item.quantity === undefined
            ? `unspecified:${recipeId}:${groupIndex}:${itemIndex}`
            : quantity === null
              ? `range:${recipeId}:${groupIndex}:${itemIndex}`
              : "measured";
        const grouping = `${id}::${unitKey(unit)}::${amountKind}`;
        let row = aggregate.get(grouping);
        if (!row) {
          row = {
            id: grouping,
            name: item.name,
            displayName: itemLabel(item),
            unit,
            quantity: 0,
            unitsSeen: new Set(),
            lines: [],
            category: groceryCategory(item.name),
          };
          aggregate.set(grouping, row);
        }
        row.unitsSeen.add(unitSignature(unit));
        if (quantity !== null) {
          const canonical = canonicalAmount(quantity, unit);
          row.quantity += (canonical?.value ?? quantity) * multiplier;
          row.hasQuantity = true;
        } else if (item.quantity && typeof item.quantity === "object") {
          row.lines.push(
            `${formatQuantity(item.quantity, unit, multiplier)} ${itemLabel(item)}`.trim(),
          );
        } else {
          row.lines.push(unspecifiedLine(item));
        }
      }
    }
  }
  for (const item of state.manual) {
    aggregate.set(`manual::${item.id}`, {
      id: `manual::${item.id}`,
      name: item.text,
      category: "Other groceries",
      manual: true,
      lines: [],
    });
  }
  return [...aggregate.values()].map((row) => {
    if (row.hasQuantity) {
      const unit = unitInfo.get(normalized(row.unit));
      const sameUnit = row.unitsSeen.size === 1 && unit;
      let amountText = shownAmount(row.quantity, unit?.canonical || row.unit);
      if (sameUnit) {
        const sourceAmount = row.quantity / unit.factor;
        const sourceUnit = row.unit;
        const plurals = {
          cup: "cups",
          tablespoon: "tablespoons",
          teaspoon: "teaspoons",
          stick: "sticks",
          clove: "cloves",
          pinch: "pinches",
          slice: "slices",
          piece: "pieces",
          sprig: "sprigs",
        };
        amountText = `${printable(sourceAmount)} ${Math.abs(sourceAmount) === 1 ? sourceUnit : plurals[sourceUnit] || sourceUnit}`;
      }
      let displayName = row.displayName;
      if (pantryName(row.name) === "egg") {
        const noun = Math.abs(row.quantity) === 1 ? "Egg" : "Eggs";
        displayName = `${noun}${row.displayName.slice(row.name.length)}`;
      }
      row.label = `${amountText} ${displayName}`.trim();
    } else row.label = row.lines[0] || row.name;
    return row;
  });
}
function renderOptions() {
  const term = normalized(picker.value);
  options.replaceChildren();
  for (const recipe of recipeIndex
    .filter((item) => normalized(item.name).includes(term))
    .slice(0, 8)) {
    if (state.recipes[recipe.id]) continue;
    const button = node("button", `+ ${recipe.name}`, "recipe-option");
    button.type = "button";
    button.addEventListener("click", () => addRecipe(recipe.id));
    options.append(button);
  }
}
async function addRecipe(id) {
  const entry = recipeIndex.find((item) => item.id === id);
  if (!entry) return;
  const generation = loadGeneration;
  const epoch = state.epoch;
  try {
    pendingLoads++;
    updateExportAvailability();
    await fetchRecipe(id, entry);
    const latest = load();
    if (generation !== loadGeneration || (latest && latest.epoch > epoch)) {
      if (latest && latest.epoch > epoch) Object.assign(state, latest);
      render();
      return;
    }
    if (!storageWriteFailed && latest && latest.epoch === epoch)
      Object.assign(state, latest);
    if (!Object.hasOwn(state.recipes, id)) state.recipes[id] = 1;
    save(`${entry.name} added.`);
    picker.value = "";
    render();
  } catch {
    if (generation === loadGeneration)
      status.textContent = `Could not load ${entry.name}. Try again when online.`;
  } finally {
    pendingLoads--;
    updateExportAvailability();
  }
}
async function fetchRecipe(id, entry) {
  if (recipeData.has(id)) return recipeData.get(id);
  if (recipeRequests.has(id)) return recipeRequests.get(id);
  const request = fetch(entry.json)
    .then(async (response) => {
      if (!response.ok) throw new Error("Recipe unavailable");
      const value = await response.json();
      recipeData.set(id, value.recipe);
      return value.recipe;
    })
    .finally(() => recipeRequests.delete(id));
  recipeRequests.set(id, request);
  return request;
}
function renderSelected() {
  selected.replaceChildren();
  for (const [id, multiplier] of Object.entries(state.recipes)) {
    const recipe = recipeIndex.find((item) => item.id === id);
    const row = node("div", undefined, "selected-recipe");
    if (!recipe) {
      row.append(node("span", `Recipe unavailable (${id})`));
      const removeMissing = node("button", "Remove", "plain");
      removeMissing.type = "button";
      removeMissing.setAttribute(
        "aria-label",
        `Remove unavailable recipe ${id}`,
      );
      removeMissing.addEventListener("click", () => {
        delete state.recipes[id];
        failedRecipes.delete(id);
        save("Unavailable recipe removed.");
        render();
        updateExportAvailability();
      });
      row.append(removeMissing);
      selected.append(row);
      continue;
    }
    row.append(node("a", recipe.name));
    row.lastChild.href = recipe.url;
    const select = document.createElement("select");
    select.setAttribute("aria-label", `Batch multiplier for ${recipe.name}`);
    for (const value of [0.5, 1, 2, 3]) {
      const option = node("option", `${value === 0.5 ? "½" : value}× batch`);
      option.value = String(value);
      option.selected = Number(multiplier) === value;
      select.append(option);
    }
    select.dataset.recipeId = id;
    select.addEventListener("change", () => {
      state.recipes[id] = Number(select.value);
      save(`${recipe.name} quantity updated.`);
      render();
      selected.querySelector(`[data-recipe-id="${id}"]`)?.focus();
    });
    row.append(select);
    const remove = node("button", "Remove", "plain");
    remove.type = "button";
    remove.setAttribute("aria-label", `Remove ${recipe.name}`);
    remove.addEventListener("click", () => {
      delete state.recipes[id];
      failedRecipes.delete(id);
      recipeData.delete(id);
      save(`${recipe.name} removed.`);
      render();
      updateExportAvailability();
    });
    row.append(remove);
    selected.append(row);
  }
}
function renderItems() {
  const rows = allIngredients();
  groups.replaceChildren();
  const categories = [...new Set(rows.map((row) => row.category))];
  for (const category of categories) {
    const section = node("section", undefined, "grocery-group");
    section.append(node("h2", category));
    const list = node("ul", undefined, "grocery-items");
    for (const row of rows.filter((item) => item.category === category)) {
      const item = node("li", undefined, "grocery-item");
      const label = node("label");
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.checked = Boolean(state.checked[row.id]);
      checkbox.addEventListener("change", () => {
        state.checked[row.id] = checkbox.checked;
        save();
        item.classList.toggle("is-checked", checkbox.checked);
      });
      label.append(checkbox, node("span", row.label));
      item.append(label);
      if (row.manual) {
        const remove = node("button", "Remove", "plain");
        remove.type = "button";
        remove.setAttribute("aria-label", `Remove ${row.name}`);
        remove.addEventListener("click", () => {
          state.manual = state.manual.filter(
            (manual) => manual.id !== row.id.slice(8),
          );
          save("Grocery item removed.");
          render();
        });
        item.append(remove);
      }
      item.classList.toggle("is-checked", checkbox.checked);
      list.append(item);
    }
    section.append(list);
    groups.append(section);
  }
  empty.hidden = rows.length > 0;
  document.getElementById("clear-list").disabled =
    rows.length === 0 && !Object.keys(state.recipes).length;
}
function render() {
  renderOptions();
  renderSelected();
  renderItems();
  document.getElementById("shopping-count").textContent = String(
    Object.keys(state.recipes).length,
  );
}
function updateExportAvailability() {
  const blocked = pendingLoads > 0 || failedRecipes.size > 0;
  for (const button of exportButtons) button.disabled = blocked;
  retryButton.hidden = failedRecipes.size === 0;
  if (failedRecipes.size) {
    const names = [...failedRecipes].map(
      (id) => recipeIndex.find((item) => item.id === id)?.name || id,
    );
    status.textContent = `Could not load ${names.join(", ")}. The exported list would be incomplete.`;
  }
}
function plainText() {
  const rows = allIngredients();
  const byCategory = [...new Set(rows.map((item) => item.category))];
  return (
    [
      "Doughpamine shopping list",
      "",
      ...byCategory.flatMap((category) => [
        category,
        ...rows
          .filter((item) => item.category === category)
          .map((item) => `${state.checked[item.id] ? "☑" : "☐"} ${item.label}`),
        "",
      ]),
    ]
      .join("\n")
      .trim() + "\n"
  );
}

picker.addEventListener("input", renderOptions);
pantryInput.value = (state.pantry || []).join(", ");
pantryInput.addEventListener("change", () => {
  const entries = pantryInput.value
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  state.pantry = entries.slice(0, 50).map((entry) => entry.slice(0, 80));
  pantryInput.value = state.pantry.join(", ");
  if (entries.length > 50 || entries.some((entry) => entry.length > 80))
    save("Saved the first 50 pantry preferences, each up to 80 characters.");
  else save("Pantry preferences saved.");
  render();
});
document.getElementById("manual-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const input = document.getElementById("manual-item");
  const text = input.value.trim();
  if (!text) return;
  if (state.manual.length >= 200) {
    status.textContent = "This list has reached its 200 manual item limit.";
    return;
  }
  state.manual.push({ id: crypto.randomUUID(), text });
  input.value = "";
  save("Grocery item added.");
  render();
});
document.getElementById("clear-list").addEventListener("click", () => {
  const dialog = document.getElementById("clear-confirm");
  dialog.returnValue = "";
  dialog.showModal();
});
document.getElementById("clear-confirm").addEventListener("close", (event) => {
  if (event.target.returnValue !== "clear") return;
  loadGeneration++;
  state.recipes = {};
  state.manual = [];
  state.checked = {};
  state.epoch = state.epoch >= Number.MAX_SAFE_INTEGER ? 1 : state.epoch + 1;
  failedRecipes.clear();
  save("Shopping list cleared.");
  render();
  updateExportAvailability();
});
retryButton.addEventListener("click", () => loadInitialData());
document.getElementById("share-list").addEventListener("click", async () => {
  const text = plainText();
  status.textContent = "Opening the share menu…";
  if (navigator.share) {
    try {
      await navigator.share({ title: "Doughpamine shopping list", text });
      status.textContent = "Choose a destination to share your list.";
      return;
    } catch (error) {
      if (error.name === "AbortError") {
        status.textContent = "Sharing cancelled.";
        return;
      }
      status.textContent = `Your browser could not open the share menu (${error.name || "unknown error"}). Tap Copy text, then use Share in Notes.`;
      return;
    }
  }
  try {
    await navigator.clipboard.writeText(text);
    status.textContent =
      "Sharing is unavailable. List copied; paste it into Notes or another app.";
  } catch {
    status.textContent =
      "Sharing and clipboard are unavailable. Use Download instead.";
  }
});
document.getElementById("copy-list").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(plainText());
    status.textContent = "Shopping list copied.";
  } catch {
    status.textContent = "Clipboard is unavailable. Use Download instead.";
  }
});
document.getElementById("download-list").addEventListener("click", () => {
  const blob = new Blob([plainText()], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = node("a");
  link.href = url;
  link.download = "doughpamine-shopping-list.txt";
  link.click();
  URL.revokeObjectURL(url);
  status.textContent = "Shopping list downloaded.";
});

async function loadSelectedRecipes() {
  pendingLoads++;
  for (const id of failedRecipes)
    if (id !== "recipe-index" && !Object.hasOwn(state.recipes, id))
      failedRecipes.delete(id);
  updateExportAvailability();
  await Promise.all(
    Object.keys(state.recipes).map(async (id) => {
      if (recipeData.has(id)) {
        failedRecipes.delete(id);
        return;
      }
      const entry = recipeIndex.find((item) => item.id === id);
      if (!entry) {
        failedRecipes.add(id);
        return;
      }
      try {
        await fetchRecipe(id, entry);
        failedRecipes.delete(id);
      } catch {
        failedRecipes.add(id);
      }
    }),
  );
  pendingLoads--;
  for (const id of failedRecipes)
    if (id !== "recipe-index" && !Object.hasOwn(state.recipes, id))
      failedRecipes.delete(id);
  render();
  updateExportAvailability();
  if (!failedRecipes.size && status.textContent.startsWith("Could not load"))
    status.textContent = "";
}
async function loadInitialData() {
  if (indexLoading) return;
  indexLoading = true;
  retryButton.hidden = true;
  failedRecipes.clear();
  if (
    status.textContent.startsWith("Could not load") ||
    status.textContent.startsWith("Recipes could not")
  )
    status.textContent = "";
  pendingLoads++;
  updateExportAvailability();
  try {
    const response = await fetch(
      document.documentElement.dataset.base + "recipe-index.json",
    );
    if (!response.ok) throw new Error("Index unavailable");
    recipeIndex = await response.json();
    recipeIndexReady = true;
    failedRecipes.clear();
    await loadSelectedRecipes();
  } catch {
    pendingLoads = 0;
    failedRecipes.add("recipe-index");
    status.textContent =
      "Recipes could not be loaded. Check your connection and try again.";
    for (const button of exportButtons) button.disabled = true;
    retryButton.hidden = false;
  }
  pendingLoads = Math.max(0, pendingLoads - 1);
  indexLoading = false;
  updateExportAvailability();
}
loadInitialData();

function syncStateFromStorage() {
  const latest = load();
  if (!latest) return;
  if (latest.epoch > state.epoch) {
    loadGeneration++;
    Object.assign(state, latest);
  } else if (latest.epoch === state.epoch && !storageWriteFailed) {
    Object.assign(state, latest);
  }
  pantryInput.value = state.pantry.join(", ");
  render();
  if (recipeIndexReady) loadSelectedRecipes();
}
window.addEventListener("storage", (event) => {
  if (event.key !== key) return;
  syncStateFromStorage();
});
window.addEventListener("pageshow", (event) => {
  if (!event.persisted) return;
  syncStateFromStorage();
});
