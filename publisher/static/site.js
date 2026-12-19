const printButton = document.getElementById("print");
if (printButton) {
  printButton.hidden = false;
  printButton.addEventListener("click", () => window.print());
}

const shoppingKey = "doughpamine-shopping-v1";
function readShoppingState() {
  try {
    const raw = localStorage.getItem(shoppingKey) || "{}";
    if (raw.length > 200_000) return { recipes: {} };
    const parsed = JSON.parse(raw);
    const recipes = {};
    if (parsed?.recipes && typeof parsed.recipes === "object" && !Array.isArray(parsed.recipes)) {
      for (const [id, multiplier] of Object.entries(parsed.recipes)) {
        if (/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) && [0.5, 1, 2, 3].includes(multiplier)) recipes[id] = multiplier;
      }
    }
    return { ...(parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {}), recipes };
  } catch {
    return {};
  }
}
function updateShoppingCount() {
  const badge = document.getElementById("shopping-count");
  if (!badge) return;
  const selected = readShoppingState().recipes || {};
  const count = Object.keys(selected).length;
  badge.textContent = String(count);
  badge.setAttribute("aria-label", `${count} ${count === 1 ? "recipe" : "recipes"}`);
}
updateShoppingCount();
window.addEventListener("storage", updateShoppingCount);
window.addEventListener("shopping-list-updated", updateShoppingCount);
document.getElementById("add-shopping")?.addEventListener("click", (event) => {
  const button = event.currentTarget;
  const state = readShoppingState();
  state.recipes ||= {};
  state.recipes[button.dataset.recipeId] ||= 1;
  try {
    localStorage.setItem(shoppingKey, JSON.stringify(state));
    updateShoppingCount();
    button.textContent = "Added to shopping list";
    setTimeout(() => (button.textContent = "Add to shopping list"), 1600);
  } catch {
    button.textContent = "Could not save list";
  }
});

const search = document.getElementById("search");
if (search) {
  const compact = matchMedia("(max-width: 360px)");
  function updateHint() {
    search.placeholder = compact.matches
      ? "Search recipes"
      : "Search recipes or ingredients";
  }
  updateHint();
  compact.addEventListener("change", updateHint);
  const normalize = (value) =>
    value.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
  const cards = [...document.querySelectorAll("[data-recipe]")];
  const empty = document.getElementById("empty");
  const status = document.getElementById("matches");
  let index;
  function filter() {
    const terms = normalize(search.value).trim().split(/\s+/);
    let count = 0;
    for (const card of cards) {
      const content =
        index.get(card.dataset.recipe) || normalize(card.textContent);
      card.hidden = !terms.every((term) => content.includes(term));
      count += Number(!card.hidden);
    }
    status.textContent = count + (count === 1 ? " recipe" : " recipes");
    empty.hidden = count !== 0;
  }
  if (cards.length) {
    fetch(document.documentElement.dataset.base + "search-index.json")
      .then((response) => response.json())
      .then((rows) => {
        index = new Map(
          rows.map((r) => [
            r.id,
            normalize(
              [
                r.name,
                r.category,
                r.description,
                ...r.tags,
                ...r.ingredients,
              ].join(" "),
            ),
          ]),
        );
        search.disabled = false;
        filter();
        search.addEventListener("input", filter);
        document.getElementById("clear").addEventListener("click", () => {
          search.value = "";
          filter();
          search.focus();
        });
        document.addEventListener("keydown", (event) => {
          if (
            event.key === "/" &&
            !event.metaKey &&
            !event.ctrlKey &&
            !event.altKey &&
            event.target !== search
          ) {
            event.preventDefault();
            search.focus();
          }
        });
      })
      .catch(() => {
        status.classList.remove("sr-only");
        status.textContent =
          "Search is unavailable. You can still browse all recipes below.";
      });
  }
}
