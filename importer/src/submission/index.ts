import { box, button, check, copy, details, el, field } from "../dom";
import type { Recipe } from "../types";
import { bytes, validated } from "../validator";

const fence = "\x60\x60\x60";
export const limit = 60000;
export function handoff(
  repository: string,
  recipe: Recipe,
  revision?: string,
  original?: string,
) {
  validated(recipe);
  if (!/^[\w.-]+\/[\w.-]+$/.test(repository))
    throw Error("Invalid cookbook repository.");
  if (revision !== undefined && !/^[a-f0-9]{64}$/.test(revision))
    throw Error("Reload the latest recipe before editing.");
  const operation = revision ? "update" : "create";
  const payload = {
    version: 1,
    operation,
    recipe,
    ...(revision ? { base_revision: revision } : {}),
    ...(original ? { original_text: original, approve_original: true } : {}),
  };
  // Keep even literal Markdown fences and HTML delimiters inside a single JSON string.
  const json = JSON.stringify(payload)
    .replaceAll("<", "\\u003c")
    .replaceAll(">", "\\u003e")
    .replaceAll("\x60", "\\u0060");
  const body = [
    "<!-- doughpamine:recipe:v1 -->",
    fence + "json",
    json,
    fence,
    "<!-- /doughpamine:recipe -->",
  ].join("\n");
  if (bytes(body) > limit)
    throw Error(
      "This submission is over 60,000 bytes. Omit the original text, shorten the recipe or download the YAML for a manual pull request.",
    );
  const url = new URL("https://github.com/" + repository + "/issues/new");
  url.searchParams.set("title", "Recipe · " + operation + " " + recipe.id);
  const blank = url.href;
  url.searchParams.set("body", body);
  return { body, blank, prefilled: url.href.length <= 7200 ? url.href : null };
}

function link(text: string, href: string, primary = false) {
  const node = el("a", primary ? "button accent" : "button", text);
  node.href = href;
  node.target = "_blank";
  node.rel = "noopener noreferrer";
  return node;
}
export function submission(
  repository: string,
  recipe: Recipe,
  revision?: string,
  originalText?: string,
) {
  const panel = box(
    "edit-section",
    el("h2", "", "Submit for review"),
    el(
      "p",
      "",
      "Opening a prefilled issue sends this recipe to GitHub. Review it there and choose Submit new issue. Only approved GitHub accounts can request a recipe pull request.",
    ),
    el(
      "p",
      "hint",
      "Keep private details out. The prefilled URL can appear in browser history. A person reviews and merges each recipe.",
    ),
  );
  const actions = box("subfields");
  function update(include: boolean) {
    try {
      const result = handoff(
        repository,
        recipe,
        revision,
        include ? originalText : undefined,
      );
      const status = el("p", "hint");
      status.setAttribute("role", "status");
      const payload = field("Issue body", result.body, () => {}, {
        area: 6,
        readOnly: true,
      });
      const fallback = details("View issue body", payload.wrapper);
      const copyButton = button("Copy issue body", () =>
        copy(result.body, status),
      );
      actions.replaceChildren();
      if (result.prefilled) {
        actions.append(
          box(
            "actions",
            link("Open prefilled issue ↗", result.prefilled, true),
          ),
          el(
            "p",
            "hint",
            "If the issue opens empty, copy the issue body below and paste it into a blank issue.",
          ),
        );
      } else {
        actions.append(
          el(
            "p",
            "",
            "This recipe is too long for a prefilled link. Copy the issue body, then paste it into a blank GitHub issue.",
          ),
        );
      }
      actions.append(
        box("actions", copyButton, link("Open blank issue ↗", result.blank)),
        status,
        fallback,
      );
    } catch (error) {
      const problem = el("p", "notice error", (error as Error).message);
      problem.setAttribute("role", "alert");
      actions.replaceChildren(problem);
    }
  }
  if (originalText && !revision) {
    panel.append(
      check(
        "Include the original input. I approve storing it in Git, including possible future public access.",
        false,
        update,
      ),
    );
  }
  update(false);
  panel.append(actions);
  return panel;
}
