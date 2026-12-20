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
  type Session = {
    authenticated: boolean;
    authorized?: boolean;
    user?: { id: number; login: string };
    csrfToken?: string;
  };
  const apiOrigin =
    document.getElementById("importer")?.getAttribute("data-api-origin") ?? "";
  const apiEnabled = apiOrigin !== "";
  const api = (path: string) =>
    new URL(
      apiOrigin
        ? apiOrigin.replace(/\/$/, "") + "/api/" + path
        : document.documentElement.dataset.base! + "api/" + path,
      window.location.href,
    ).href;
  const credentials = () =>
    new URL(api("session")).origin === window.location.origin
      ? "same-origin"
      : "include";
  async function getSession(): Promise<Session | null> {
    const response = await fetch(api("session"), {
      cache: "no-store",
      credentials: credentials(),
      headers: { Accept: "application/json" },
    });
    if (response.status === 404) return null;
    if (!response.ok) throw Error("Could not check GitHub sign-in.");
    const value = (await response.json()) as Session;
    if (typeof value.authenticated !== "boolean") throw Error();
    return value;
  }
  const panel = box(
    "edit-section",
    el("h2", "", "Submit for review"),
    el(
      "p",
      "",
      apiEnabled
        ? "Your recipe stays on this device until you choose Import recipe. Submitting creates a public GitHub issue right away; the owner reviews the proposed recipe before it appears in the cookbook."
        : "Your recipe stays on this device until you open a GitHub issue. The owner reviews the proposed recipe before it appears in the cookbook.",
    ),
    el(
      "p",
      "hint",
      "Do not include private details. The prefilled URL can appear in browser history. Only the owner can merge a recipe into the public cookbook.",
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
      const login = box("actions");
      const manual = details("Use a GitHub issue instead");
      const manualActions = box("subfields");
      if (result.prefilled) {
        manualActions.append(
          link("Add Recipe on GitHub ↗", result.prefilled, true),
          el(
            "p",
            "hint",
            "If the issue opens empty, copy the issue body below and paste it into a blank issue.",
          ),
        );
      } else {
        manualActions.append(
          el(
            "p",
            "",
            "This recipe is too long for a prefilled link. Copy the issue body, then paste it into a blank GitHub issue.",
          ),
        );
      }
      manualActions.append(
        box(
          "actions",
          copyButton,
          link("Open blank GitHub issue ↗", result.blank),
        ),
        fallback,
      );
      manual.append(manualActions);
      const operation = revision ? "update" : "create";
      const requestKey = apiEnabled ? crypto.randomUUID() : "";
      const showSignedIn = (signedIn: Session) => {
        login.replaceChildren(
          el(
            "span",
            "hint",
            `Signed in as ${signedIn.user?.login ?? "GitHub user"}.`,
          ),
          button("Sign out", async () => {
            try {
              const response = await fetch(api("logout"), {
                method: "POST",
                credentials: credentials(),
                headers: { "X-CSRF-Token": signedIn.csrfToken! },
              });
              if (!response.ok) throw Error();
              login.replaceChildren(
                link("Sign in with GitHub ↗", api("auth/start"), true),
              );
              status.textContent = "Signed out.";
            } catch {
              status.textContent = "Could not sign out. Please try again.";
            }
          }),
        );
      };
      const importButton = button("Import recipe", async () => {
        importButton.disabled = true;
        status.textContent = "Checking GitHub sign-in…";
        try {
          const signedIn = await getSession();
          if (signedIn === null) {
            status.textContent =
              "Secure sign-in is unavailable here. Use the GitHub issue fallback below.";
            manual.open = true;
            importButton.disabled = false;
            return;
          }
          if (!signedIn.authenticated) {
            status.textContent =
              "Sign in in the new tab, return here, then choose Import recipe again. Your recipe stays in this tab.";
            login.replaceChildren(
              link("Sign in with GitHub ↗", api("auth/start"), true),
            );
            importButton.disabled = false;
            return;
          }
          if (signedIn.authorized === false || !signedIn.csrfToken) {
            status.textContent =
              "This GitHub account is not authorized to submit recipes. Contact the cookbook owner.";
            importButton.disabled = false;
            return;
          }
          showSignedIn(signedIn);
          status.textContent = "Sending your recipe for review…";
          const response = await fetch(api("issues"), {
            method: "POST",
            credentials: credentials(),
            headers: {
              Accept: "application/json",
              "Content-Type": "application/json",
              "X-CSRF-Token": signedIn.csrfToken,
            },
            body: JSON.stringify({
              title: `Recipe · ${operation} ${recipe.id}`,
              body: result.body,
              idempotencyKey: requestKey,
            }),
          });
          if (response.status === 401) {
            status.textContent =
              "Your sign-in expired. Sign in again, then choose Import recipe.";
            login.replaceChildren(
              link("Sign in with GitHub ↗", api("auth/start"), true),
            );
            importButton.disabled = false;
            return;
          }
          if (response.status === 403) {
            status.textContent =
              "This GitHub account is not authorized to submit recipes. Contact the cookbook owner.";
            importButton.disabled = false;
            return;
          }
          if (response.status === 429) {
            status.textContent =
              "Too many submissions. Wait a moment, then try again.";
            importButton.disabled = false;
            return;
          }
          if (!response.ok) throw Error();
          const submitted = (await response.json()) as {
            issueUrl: string;
            issueNumber: number;
          };
          const issueUrl = new URL(submitted.issueUrl);
          const [owner, name] = repository.split("/");
          const issuePath = issueUrl.pathname.split("/");
          if (
            issueUrl.origin !== "https://github.com" ||
            issuePath.length !== 5 ||
            issuePath[1] !== owner ||
            issuePath[2] !== name ||
            issuePath[3] !== "issues" ||
            !/^[1-9][0-9]*$/.test(issuePath[4]) ||
            !Number.isSafeInteger(submitted.issueNumber)
          )
            throw Error();
          status.textContent = `Recipe submitted as issue #${submitted.issueNumber}. The owner will review it before publication.`;
          login.append(link("Open recipe issue ↗", issueUrl.href));
          importButton.textContent = "Submitted";
        } catch {
          status.textContent =
            "Could not submit right now. Your recipe is still here; retry or use the GitHub issue fallback below.";
          importButton.disabled = false;
          manual.open = true;
        }
      });
      actions.replaceChildren(
        box("actions", ...(apiEnabled ? [importButton] : [])),
        login,
        status,
        manual,
      );
      const authDenied =
        new URLSearchParams(location.search).get("auth") === "denied";
      if (!apiEnabled) {
        status.textContent =
          "Secure sign-in is not configured yet. Open or copy a GitHub issue below.";
        manual.open = true;
      } else
        void getSession().then(
          (signedIn) => {
            if (signedIn === null) {
              status.textContent =
                "Secure sign-in is not available. You can use the GitHub issue fallback below.";
              manual.open = true;
            } else if (!signedIn.authenticated) {
              status.textContent = authDenied
                ? "That GitHub account is not authorized to submit recipes. Contact the cookbook owner."
                : "Sign in with GitHub before submitting a recipe.";
              login.replaceChildren(
                link("Sign in with GitHub ↗", api("auth/start"), true),
              );
            } else if (signedIn.authorized === false || !signedIn.csrfToken) {
              if (signedIn.authenticated && signedIn.csrfToken)
                showSignedIn(signedIn);
              status.textContent =
                "This GitHub account is not authorized to submit recipes. Contact the cookbook owner.";
            } else {
              status.textContent =
                "Choose Import recipe when you are ready to submit.";
              showSignedIn(signedIn);
            }
          },
          () => {
            status.textContent =
              "Could not check GitHub sign-in. You can use the GitHub issue fallback below.";
            manual.open = true;
          },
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
        "Include the original input. I understand it will appear in the public GitHub issue and, after merge, the public repository.",
        false,
        update,
      ),
    );
  }
  update(false);
  panel.append(actions);
  return panel;
}
