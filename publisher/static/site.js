const printButton = document.getElementById("print");
if (printButton) {
  printButton.hidden = false;
  printButton.addEventListener("click", () => window.print());
}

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
