# Doughpamine — implementation plan

**Status:** Ready for implementation · updated 2026-12-19  
**Project name:** Doughpamine (`doughpamine`)  
**Target:** A Git-backed family cookbook with native Apple HomeView cooking support.  
**Primary workflow:** Write → Import → Review → Pull request → Merge → Cook.

## 0. Confirmed project configuration

| Setting | Value |
|---|---|
| Project / site name | Doughpamine |
| GitHub repository | https://github.com/rmcleod8/doughpamine |
| Git remote | `https://github.com/rmcleod8/doughpamine.git` |
| GitHub owner | `rmcleod8` |
| Repository visibility | Private during implementation (owner-reported); may become public if necessary for hosting, only after explicit owner approval |
| Production branch | `main` (verify actual default branch before configuring) |
| Primary site URL (recommended, confirm before DNS changes) | `https://doughpamine.kitchen/` |
| Additional owned domains | `doughpamine.eat`, `doughpamine.xyz` |
| Default GitHub Pages URL, if enabled | `https://rmcleod8.github.io/doughpamine/` |
| Registrar / DNS provider / GitHub billing plan | Unknown; ask only when needed |

All three domains have already been purchased, and the GitHub repository has already been created by the owner. Do not create another repository or purchase domains. Clone/open the existing repository using authorized credentials, inspect its contents and preserve any existing work. No remote access, DNS configuration, deployment, or device testing has yet been verified.

**Rollout decision:** Build, test and iterate while the repository remains private. GitHub Free permits Pages only from public repositories; eligible paid GitHub plans can publish Pages from a private source repository, and ordinary Pages sites are public regardless of source visibility. Check the owner's eligibility at the deployment gate. If Pages is unavailable privately, ask the owner whether to make the repository public (allowed in principle, not preauthorized), or keep it private and use a static host supporting private repositories. Do not require a paid plan or a visibility change simply to implement the software. Continue local development and private CI if hosting is pending; the physical HomeView release gate still applies before migration.

**Domain strategy (recommendation, not an owner-confirmed assignment):** Use `doughpamine.kitchen` as the canonical public cookbook; reserve `doughpamine.eat` and `doughpamine.xyz` initially. After the primary site works, optionally set up HTTPS 301/308 redirects from the alternate domains to the primary domain, preserving path and query where supported. Use a registrar redirect service or other approved static forwarding mechanism; DNS records alone do not create HTTP redirects. Do not point alternate domains at Pages without configuring supported routing, create duplicate sites, change nameservers, or pay for forwarding without approval. All generated recipe links and metadata use the canonical site URL once confirmed.

## 1. Goals and constraints

Replace Airtable with a portable recipe repository and a fast static website. The owner and household should be able to paste natural-language recipes on a phone, review structured data, and submit a PR without needing to edit YAML or use a local terminal. Existing Airtable content will be imported in a one-time batch migration.

- GitHub is the single source of truth, review mechanism and CI/CD platform; GitHub Pages is the preferred static host.
- Use the purchased Doughpamine domains; prefer the apex `doughpamine.kitchen` subject to confirmation. No incremental hosting cost is the target, subject to the selected plan and usage limits.
- Keep the existing repository and issue queue private during implementation. Access to the private repo is required to submit issues. Published site content is intended to be publicly readable without login for HomeView; verify owner approval before public deployment. A private repository does not imply a private Pages site. Before any public visibility change, audit the entire Git history, branches, issue/PR content, attachments and committed files for private information and credentials; never publish raw exports or sensitive data.
- No database, persistent app server, browser-held GitHub credentials, mandatory AI, tracking, or advertising.
- Plain text is the primary input; structured YAML is the storage format, not the authoring interface.
- Preserve original wording, quantities, units, and ambiguous input. Never invent missing instructions, convert units silently, or publish incomplete recipes.
- Native Apple HomeView cooking compatibility is a release gate. WebKit documents Schema.org Recipe JSON-LD support, but actual device behavior must be tested.
- Grams-first display when the recipe already uses grams. Preserve other units without implicit conversion.

## 2. Architecture and decisions

```mermaid
flowchart TD
  A[Plain text on phone or desktop] --> B[Static browser importer]
  C[Airtable CSV export] --> D[Offline migration CLI]
  B --> E[Map, edit, validate, preview]
  E --> F[GitHub issue handoff]
  F --> G[Authorized import workflow]
  G --> H[Recipe PR]
  D --> H
  H --> I[CI validation and preview]
  I --> J[Human review and merge]
  J --> K[Canonical YAML on main]
  K --> L[Python static publisher]
  L --> M[GitHub Pages and custom domain]
  M --> N[HomeView, phone, desktop]
```

| Component | Default implementation |
|---|---|
| Canonical storage | YAML, one recipe per file, versioned JSON Schema |
| Publisher | Python 3.12+, Jinja2, PyYAML safe loader, jsonschema |
| Browser importer | TypeScript, vanilla HTML/CSS, small bundler, AJV, YAML serializer |
| Tests | pytest, Vitest, browser smoke tests where practical |
| Search | Static JSON index, local browser filtering |
| Submission | Prefilled GitHub issue; Actions creates branch/PR |
| Initial automation credential | Built-in GITHUB_TOKEN, with manual PR workflow approval if required |
| Optional improved credential | Repository-scoped GitHub App installation token |
| Hosting | GitHub Pages custom Actions deployment, subject to plan/visibility gate; portable static artifact if an alternative host is needed |
| Recipe metadata | Server-rendered Schema.org Recipe JSON-LD |

Use Python/TypeScript rather than a frontend framework; dependency versions must be pinned or locked and installation reproducible. Avoid duplicating schema definitions. The browser and Python validator consume the same schema. Use shared JSON fixtures to test cross-runtime consistency. A strict offline local importer is optional: browser parsing runs locally, but initial site loading and GitHub submission need connectivity. Offline CSV migration is separate.

The issue-to-PR design is intentional: the browser never needs OAuth, a PAT or a server. The owner confirms the GitHub issue submission, then the workflow opens the PR. Direct PR API creation from a browser would need authenticated credentials and is not the MVP. Provide copy/download YAML as a permanent escape hatch.

## 3. Repository layout

```text
doughpamine/
├── AGENTS.md
├── IMPLEMENTATION.md
├── PROGRESS.md
├── README.md
├── .github/
│   ├── ISSUE_TEMPLATE/recipe-submission.yml
│   ├── pull_request_template.md
│   └── workflows/
│       ├── validate.yml
│       ├── import.yml
│       └── publish.yml
├── recipes/<category>/<id>.yaml
├── sources/                    # original text approved for eventual public exposure only
├── images/
├── schemas/recipe.v1.schema.json
├── config.yaml                 # repo/site settings; no secrets
├── importer/
│   ├── src/{adapters,parser,mapper,validator,serializer,submission}/
│   └── tests/
├── publisher/
│   ├── build.py
│   ├── templates/
│   └── static/
├── scripts/
│   ├── migrate_airtable.py
│   └── process_submission.py
├── tests/fixtures/
├── pyproject.toml
├── package.json
├── package-lock.json
├── Makefile
└── .gitignore
```

Use an ignored local directory for raw Airtable backups and migration reports that may contain private material. Do not commit the raw export. Generated `dist/` is not checked in. Publish only an explicit artifact allowlist (site files and approved public images), never repository source files, secrets, backups, or draft records.

Provide `make setup`, `make test`, `make validate`, `make build`, `make serve`, and document equivalent commands for platforms without Make. `make build` generates `dist/`; `make serve` serves it locally. No GitHub credentials required for local build or tests.

## 4. Canonical recipe format (v1)

The schema must be independent of the external Schema.org representation.

### First recipe: Sprinkle Cookies (owner-confirmed)

The bundle includes `recipes/desserts/sprinkle-cookies.yaml`, Doughpamine's first real recipe. Use it as the Milestone 1 sample, initial homepage card, first recipe page, and importer round-trip fixture. The owner supplied all ingredient amounts except sprinkles, the preparation sequence, the recipe name, a 1-hour refrigeration time, and baking at 350°F for 9–11 minutes. Preserve the original US measurements (no silent conversion); unspecified yield, prep time, flour type, butter type and sprinkle quantity must remain unknown. Do not invent shaping, slicing, or cooling instructions. Preserve the cook-time range in the visible instructions and JSON-LD; do not invent a single cook time or timer for a range. Leave `timing.cook_minutes` null in schema v1 unless range support is deliberately added and tested. The recipe's published status means it is eligible for the local build, not that public deployment is authorized.

Expected local and production recipe path: `/recipes/sprinkle-cookies/`. Ensure the visible page and Recipe JSON-LD preserve every ingredient (including sprinkles), eight ordered steps, 60-minute chill and 350°F/9–11 minute bake. Confirm the eventual native mode on HomeView at H4. The forthcoming schema and tests must accept the supplied file; schema validation is not yet implemented.

The following sourdough example is an illustrative schema fixture, not an additional verified recipe; do not publish it as real content.

```yaml
schema_version: 1
id: sourdough-focaccia
name: Sourdough Focaccia
status: published
category: bread
tags: [sourdough, focaccia, overnight]
description: Overnight sourdough focaccia.
yield:
  quantity: 1
  unit: tray
timing:
  prep_minutes: null
  cook_minutes: null
  rest_minutes: null
ingredients:
  - group: Dough
    items:
      - name: Bread flour
        quantity: 500
        unit: g
        original: 500g bread flour
      - name: Water
        quantity: 375
        unit: g
        original: 375g water
      - name: Active starter
        quantity: 75
        unit: g
        original: 75g starter
      - name: Salt
        quantity: 13
        unit: g
        original: 13g salt
  - group: Topping
    items:
      - name: Olive oil
        quantity: null
        unit: null
        qualifier: as needed
        original: Olive oil as needed
instructions:
  - text: Mix starter and water.
  - text: Incorporate flour and salt.
  - text: Rest for 30 minutes.
    timer_seconds: 1800
  - text: Continue with the owner-approved remaining steps.
notes: []
source:
  type: original
  url: null
  author: null
image: null
```

**Implementation contract:**
- Stable global `id`, lowercase slug matching `^[a-z0-9]+(?:-[a-z0-9]+)*$`; never use the display name or uncontrolled user text as a path. Use `recipes/<category>/<id>.yaml` and a controlled category slug. Recipe URLs depend on ID, not category, so changing category doesn't break links.
- Categories: breakfast, bread, appetizers, mains, sides, desserts, drinks, other; tags free-form, normalized and bounded. Use a shared config/schema source for categories.
- Status `draft` or `published`; drafts can be incomplete and must be excluded from generated pages and indexes. Use conditional schema requirements for published recipes (nonempty title, category, ingredient groups/items, instructions). Do not use placeholder instructions for real published content.
- Quantity accepts positive finite number, null, or a structured range `{min,max}`. For fractions, retain original display string and parsed numeric value; do not lose precision in presentation. Reject inverted ranges and unsafe numeric values. Countable ingredients may have null unit. Support qualifiers, optional ingredients, substitutions, original line, and optional display quantity; preserve original ingredient order and wording.
- Instructions are ordered objects with required text and optional explicitly known timer seconds and temperature `{value, unit: F|C}`. Keep multiple or ambiguous durations in text unless explicitly reviewed. Unknown times are null/omitted, not zero. Do not derive total time when stages overlap or are missing.
- Optional description, notes, source attribution, locally hosted image and original-source reference. Only commit original text that the owner authorizes for public storage. Keep public provenance minimal.
- Explicit schema version and strict known properties; validate paths, duplicates, missing image references, malformed YAML, unsafe paths, resource limits and unknown fields. Use safe YAML loading, reject duplicate keys and unsafe/custom tags. Limit depth/aliases and size. Keep input as inert text.

## 5. Publisher and website

Generate routes `/`, `/recipes/`, `/recipes/<id>/`, `/categories/<category>/`, `/tags/<tag>/`, `/import/`, `/search-index.json`, `/recipe-index.json`, and published per-recipe JSON files for editing. Use configured base path so both `owner.github.io/repo/` and a custom-domain root work. Site must work before DNS is configured. Use relative URLs or a tested base-path helper; absolute canonical and image URLs use the configured production base URL.

Homepage: Doughpamine branding, prominent search, categories, optionally recent additions/updates (use actual Git history or explicit dates, not build time), optional image cards. Search by recipe title, tags, description and ingredient names with no remote service. Recipe pages: large readable text, generous touch targets, ingredient groups, numbered instructions, known times/yield, notes, attribution, edit link, print style. No JavaScript needed to read a recipe. Avoid hover-only UI, modal overlays, layout shifts and third-party assets. No external fonts required. Provide accessible headings, labels, focus and contrast.

### HomeView integration

Generate one `application/ld+json` script with `@context: https://schema.org` and `@type: Recipe` in the initial HTML. Serialize safely (including escaping `<` in JSON script data) and autoescape HTML templates. Map name, description, optional image, category, tags/keywords, yield, known prep/cook/total times as ISO 8601 durations, ingredient lines as strings and instructions as ordered `HowToStep` objects with text and optional stable anchors. Flatten ingredient groups without inventing quantities. Preserve explicit timer words in step text. Optional canonical structured timer values do not guarantee Apple will interpret them; do not invent undocumented Apple-specific fields. Omit unknown metadata. Ensure visible recipe and metadata match; validate against Schema.org and test real HomeView.

Example (illustrative metadata fragment):
```json
{
  "@context": "https://schema.org",
  "@type": "Recipe",
  "name": "Example recipe",
  "recipeIngredient": ["500 g bread flour", "375 g water"],
  "recipeInstructions": [
    {"@type": "HowToStep", "text": "Mix the flour and water."},
    {"@type": "HowToStep", "text": "Rest for 30 minutes."}
  ]
}
```

Physical acceptance: navigate to HTTPS recipe page, confirm native cooking action is offered, ingredients and steps are complete and ordered, explicit durations appear or trigger timers where supported, touch targets/readability are acceptable, iPhone handoff works where supported. Record HomeView software version and observed behavior. If native mode fails, debug metadata and compare WebKit guidance; keep ordinary static recipe page usable. Do not migrate real recipes until the device gate passes or owner explicitly accepts a fallback.

## 6. Browser importer and mapper

MVP `/import/`: large paste box, structured editor, category/tags, editable ingredient groups/rows, reorderable steps, warnings, preview, YAML copy/download, and Submit. Editing starts from a published recipe's structured JSON and includes a revision hash. Keep text local until the user chooses submission. No browser tokens, no remote AI, no required connection during already-loaded local parsing. Do not persist raw content in localStorage by default; optional explicit local draft saving can be added later.

Adapters:
- Plain text: deterministic parser, primary path.
- YAML and JSON: safe load and schema mapping, same review UI.
- Airtable CSV: separate offline migration CLI, same canonical contract.
- Later: Markdown, recipe URLs (extract Recipe JSON-LD), image transcription and optional local/hosted LLM. Browser URL fetching may be blocked by CORS; use local CLI or user-supplied HTML, not an open proxy. Optional LLM use must be reviewed and never required; no embedded keys.

Parse common forms such as `500g flour`, `flour — 500 grams`, `1 1/2 cups milk`, `½ tsp salt`, `2–3 cloves garlic`, `salt to taste`, `2 eggs`, group headings and numbered instructions. Normalize recognized unit aliases, preserve original line. Separate ingredient and instruction candidates based on headings and context; do not assume every line beginning with a number is an ingredient. Ambiguous/unrecognized lines go into a visible review queue; no silent drops. Extract explicit times/temperatures but never estimate. Allow user to mark optional items or resolve unknowns. Keep original input in editor and optionally include approved original text in submission. Validate in browser; authoritative validation occurs in CI.

Define adapter result: `{recipe, originalText, warnings, unresolvedLines}`. All adapters feed the same editor and validator. Serialization must round-trip without changing meaningful quantities, text or order.

## 7. GitHub submission workflow

### 7.1 Browser handoff

Generate a prefilled issue URL using documented GitHub title/body query parameters. Encode data with URLSearchParams. Use a versioned, machine-readable payload inside clear delimiters and parse only the designated payload. Prefer JSON for transport (less ambiguous), then serialize canonical YAML in the workflow. Include operation `create` or `update`, recipe, base revision (required for update), and optional approved original text. Do not include user secrets. Open the submission at `https://github.com/rmcleod8/doughpamine/issues/new` with documented query parameters. Human reviews and submits through GitHub's own login. While the repo is private, household submitters must have appropriate repository access and be on the submission allowlist; the public recipe website does not grant write access. For large payloads, URL length limits may prevent prefilling; provide an explicit copy payload + open blank issue fallback (also available if mobile browser handoff fails). Set documented input size caps and show helpful errors. No automatic issue submission without user action.

### 7.2 import.yml

Trigger on `issues: opened` and authorized manual retry (`workflow_dispatch` with issue number); only recognized recipe submissions. An optional label/retry process can be added after MVP. Read issue author identity from GitHub event/API and check configured allowlist of immutable user IDs (optionally show usernames). Never rely on user-supplied identity, issue label, or issue content as proof of authorization. Unconfigured allowlist denies all. If retrying, re-fetch issue and check original author and current payload; restrict retry to authorized maintainers. Read configuration from trusted main, not user branches.

1. Authorize before acquiring elevated credentials or processing payload. Reject unauthorized submissions without privileged writes.
2. Parse bounded versioned payload from event file/API via a script, not expression interpolation in shell commands. Strictly validate and normalize. No eval, shell execution, template execution, arbitrary file fetches, or workflow changes from user content.
3. Checkout trusted main; validate ID/category/path and ensure create does not overwrite. For update, compare submitted canonical revision hash to current recipe hash. Reject stale changes and direct user to reload.
4. Use branch `recipe/<issue-number>-<id>`, commit `recipe: add/update <id>`. Restrict changed paths to recipes and explicitly approved sources. If moving categories, handle old path deliberately. Do not include configuration or workflow changes.
5. Validate full repository and build preview before pushing. Recheck base state as appropriate. Use per-issue concurrency; re-runs must find existing PR/branch and not duplicate or overwrite unrelated edits. Detect same-ID concurrent PR conflicts; require latest-main CI validation before merge.
6. Push and create PR targeting main. Comment PR link on issue and record submission status. Close issue when merged or explicitly rejected; keep useful errors without leaking secrets. Never auto-merge.

MVP credential: job-level GITHUB_TOKEN permissions only as needed (`contents: write`, `pull-requests: write`, `issues: write`), with separate read-only authorization job where feasible. GitHub's repository setting permitting Actions to create PRs may need to be enabled. Current GitHub docs state that PR workflows triggered by GITHUB_TOKEN-created/updated PRs can require human approval. Explicitly document this in runbook and test it; never work around it with unsafe `pull_request_target` code execution. Use manual approval initially. If owner wants unattended validation, configure a repository-scoped GitHub App token with only necessary contents and PR permissions; issue comments can continue using GITHUB_TOKEN. Store credentials in Actions secrets, never in files. Pin third-party actions to reviewed commit SHAs. Use no privileged token on untrusted PR validation jobs.

## 8. Validation and publishing

`validate.yml`: trigger on PR and relevant main pushes; read-only permissions, no secrets. Check JSON Schema, duplicate IDs, file paths, categories, image references, safe data, parser fixtures and unit tests; build all static output; parse emitted JSON-LD, ensure visible text parity, check links and base path, test mobile layout/importer, upload preview artifact. Include adversarial input cases (XSS, path traversal, malformed YAML, shell expressions, duplicate keys, oversized payloads, stale update, unauthorized submitter). Use a stable required check name for branch protection.

`publish.yml`: trigger on main push and manual dispatch (guard main only); validate and build before deploy. Prepare a host-neutral build artifact first. Until H2 is confirmed, make the live deployment conditional on an explicit non-secret repository setting (for example, `PUBLISH_ENABLED=true`, default off) and the selected host. For GitHub Pages, use official Pages artifact/upload/deploy workflow with environment `github-pages`, narrowly scoped `pages: write` and `id-token: write` for deployment, read-only build job. Concurrency avoids out-of-order deploys. Do not publish PR previews publicly. Validate production URL and base path, artifact root `index.html`, and static resources. Human merges trigger main deployment normally; do not rely on token-generated pushes to trigger Pages builds. Document rollback via revert PR and redeploy. For custom Actions publishing, GitHub Pages domain is set in repository settings; a CNAME file is not required.

Branch rules where available: require PR and passing validation check, protect main from force pushes/deletion, delete merged branches, deployment restricted to main. Avoid rules that require a separate reviewer if the owner is the only maintainer unless the owner chooses that. Test the actual repo plan/permissions; report unsupported protections.

## 9. Airtable migration (offline)

Do not request an Airtable API token. Owner exports CSV views/table including relevant fields; if multiple linked tables/attachments exist, inspect exported representation and obtain necessary files explicitly. Preserve an offline backup outside Git. Inspect actual headers and record shapes; do not assume names or linked records. Implement configurable mapping for title, ingredients, instructions, tags, category, timing, yield, notes, source and photos as applicable. Unmapped fields and incomplete entries must be reported. Preserve Airtable ID when available; generate stable deterministic IDs otherwise and report duplicates/collisions. Do not overwrite files unless explicitly requested. Use shared canonical fixtures and mapping rules consistent with browser importer.

```bash
python scripts/migrate_airtable.py --input /path/to/export.csv \
  --mapping /path/to/mapping.yaml --output recipes --dry-run
```

Dry run reports total rows, mapped, drafts, warnings, skipped, duplicates, missing attachments and unmapped fields. Reconcile all rows; apply only after owner review, validate complete batch, submit migration PR, sample against original, confirm counts and actual device use. Keep Airtable until owner signs off. Do not upload raw CSV or private source material to Git, even while the repo is private, because visibility may change later.

## 10. Milestones and human gates

Codex: execute in milestone order where dependencies allow. A pending H2/H3/H4 hosting or device gate does not block unrelated local work or private CI in M2–M4. Bulk migration remains gated on HomeView acceptance or explicitly approved fallback. Keep `PROGRESS.md` current, run tests and record evidence. Each gate below specifies work the owner may need to perform; automate only authorized operations using existing access. Give exact click paths adapted to actual repo settings, expected outcome and verification. Never request secrets in chat. If waiting for one gate, continue unrelated local work without misreporting completion.

### M1 — Proof of concept

- [ ] Initialize project scaffold, minimal schema, safe publisher, included Sprinkle Cookies recipe, CSS, JSON-LD, and Pages workflow. Validate the supplied recipe; do not substitute the illustrative focaccia example.
- [ ] Build/test locally; confirm root and project-path deployments.
- [x] Owner created private repository `rmcleod8/doughpamine` and bought all three domains (owner-reported).
- [ ] **HUMAN GATE H1:** authorize access to the existing private repo if necessary; verify remote, branch and visibility. Do not create a new repo.
- [ ] **HUMAN GATE H2:** after local/private CI success, check Pages eligibility and choose hosting path. Confirm public site content; if a public repo is needed, present visibility audit and request explicit owner approval before switching. Enable Actions-based Pages and approve initial deploy as necessary. Verify default Pages URL.
- [ ] **HUMAN GATE H3:** confirm `doughpamine.kitchen` as the primary domain, verify ownership, configure apex and www DNS, enable HTTPS and verify certificate. Can initially test default Pages URL without DNS. Alternate domain redirects are optional follow-up.
- [ ] **HUMAN GATE H4:** physical HomeView test using Sprinkle Cookies, record results.

Exit: sample page deploys and native cooking mode works, or documented owner-approved fallback; no bulk migration before this gate.

### M2 — Publishing platform

- [ ] Finalize schema v1; implement complete publisher, navigation, search, indexes, accessibility, print, edit links, safe escaping and test coverage.
- [ ] Implement validate/publish workflows and document CLI commands.
- [ ] Verify manually authored PR validates and owner merge publishes.
- [ ] **HUMAN GATE H5:** enable branch protections/required check where supported.

Exit: validated recipe PRs automatically produce searchable public pages after owner merge.

### M3 — Importer

- [ ] Browser text/JSON/YAML adapters, review editor, quantity and grouping logic, ambiguity handling, schema validation, preview, copy/download, edit mode.
- [ ] Cross-runtime fixture tests and mobile tests; verify no content sent during parsing.
- [ ] Test common, ambiguous, malformed and long inputs.

Exit: text can be transformed into reviewed canonical YAML on phone/desktop without manual YAML editing.

### M4 — Submission and PR automation

- [ ] Implement issue handoff, allowlist, bounded payload, processor, branch/PR creation, issue reporting, stale/duplicate prevention and security tests.
- [ ] **HUMAN GATE H6:** supply authorized GitHub usernames, enable required Actions settings, approve workflow runs as needed. Optional GitHub App only if needed.
- [ ] **HUMAN GATE H7:** perform real iPhone submit → GitHub issue → PR → checks → owner merge → site update smoke test. Test edit and stale edit rejection.

Exit: everyday authoring works entirely from phone or desktop browser; no manual Git commands necessary for recipe creation.

### M5 — Airtable migration

- [ ] **HUMAN GATE H8:** export existing recipes/attachments as needed and provide files to local Codex workspace.
- [ ] Inspect mapping; implement migration; dry run and reconcile counts.
- [ ] **HUMAN GATE H9:** owner reviews ambiguity report, resolves unknowns and approves batch PR.
- [ ] Verify all published/draft/skipped counts; check representative original data and HomeView.
- [ ] **HUMAN GATE H10:** owner confirms migration completeness and archive decision. Never delete Airtable automatically.

Exit: GitHub is the authoritative repository, with recoverable Airtable backup.

### M6 — Backlog, not MVP

Ingredient checkboxes; serving scaling and precise fraction formatting; baker's percentages and starter hydration; pan adjustments; shared base recipes and variations (resolve to complete recipes at build time); recipe URL/Markdown/image import; optional AI-assisted mapping; favorites; meal planning; grocery lists; offline PWA. Add only after the core release meets acceptance criteria. Keep recipe engine separable from personal recipe content if later open-sourcing it independently.

## 11. Human setup runbook

Use the concrete repo and purchased domains in §0. Do not ask the owner to repeat them. The primary domain assignment, actual default branch, hosting eligibility, DNS provider, and authorization are unverified; collect only those values needed for the next gate. Give direct settings links and commands using the real repository. Mark gate `verified` only after proof, or record an explicitly approved exception.

| Gate | Owner action | Codex verification |
|---|---|---|
| H1 | Authorize existing private repo if needed | `gh auth status`, `git remote -v`, `gh repo view rmcleod8/doughpamine`; verify intended remote/visibility |
| H2 | Confirm hosting eligibility, authorize public exposure/visibility change only if needed, enable Pages and Actions | Visibility audit, actual settings, Actions run success and default URL HTTP 200 |
| H3 | Confirm primary apex, add verification TXT and correct apex/www records, enforce HTTPS | DNS lookup, Pages settings, valid HTTPS and canonical links |
| H4 | Open recipe on physical HomeView | Owner reports observed native mode/steps/timers and software version |
| H5 | Configure main branch rules | Inspect actual protection and test PR required checks |
| H6 | Confirm authorized users, allow Actions PRs, approve CI or optional App | Authorized PR opens; unauthorized attempts fail; CI runs |
| H7 | Test iPhone authoring and merge | Trace issue, PR, checks, deploy and recipe URL |
| H8 | Export Airtable CSV and attachments | Local file inventory and header inspection; no upload to public Git |
| H9 | Review dry run and approve migration PR | Reconciled counts, validated batch and sampled fidelity |
| H10 | Confirm successful migration, archive Airtable if desired | Final sign-off; retain offline backup |

### H1 — GitHub repository

The owner has already created [rmcleod8/doughpamine](https://github.com/rmcleod8/doughpamine), private for development. Check existing checkout and `git remote -v`. If GitHub CLI is available, check `gh auth status`; if unauthenticated, owner runs `gh auth login` and completes browser authorization. Query `gh repo view rmcleod8/doughpamine --json nameWithOwner,visibility,defaultBranchRef,url`. If no checkout exists, use `gh repo clone rmcleod8/doughpamine` (or authenticated `git clone https://github.com/rmcleod8/doughpamine.git`). For an empty repo, initialize the scaffold and establish main after inspecting the remote. Do not overwrite existing files or create a second repository. Keep the repo private, use synthetic test data and private CI artifacts, and never request credentials in chat. Use existing authenticated CLI rather than introducing another token.

### H2 — GitHub Pages

1. Open [Pages settings](https://github.com/rmcleod8/doughpamine/settings/pages). Verify the GitHub plan supports Pages from a private personal repo if retaining privacy. GitHub Free requires a public repo for Pages; GitHub Pro and other eligible plans support private source repos. The generated personal Pages website remains public. Do not upgrade a subscription automatically.
2. If Pages is not available privately, show the owner the visibility/history audit and options: (A) make the existing repo public after explicit confirmation; (B) retain privacy and use an approved static host with private-repo support, e.g. Cloudflare Pages, deploying only validated `dist/` from main without public PR previews. Do not add an alternative hosting integration unless needed and approved. If choosing A, guide the owner to [repository settings](https://github.com/rmcleod8/doughpamine/settings) → General → Danger Zone → Change repository visibility, explain that source, history and issue/PR data become public, and verify resulting visibility with `gh repo view`. Owner may also defer all publishing and continue private development.
3. For Pages, Settings → Pages → Build and deployment → Source → GitHub Actions. Check [Actions settings](https://github.com/rmcleod8/doughpamine/settings/actions), confirm site exposure, then enable the explicit publishing setting and trigger the initial main deployment. If environment approval appears, show exact run and explain what approval authorizes.
4. Verify URL from deployment output and HTTPS checks. Expected default Pages project site: `https://rmcleod8.github.io/doughpamine/`. For an alternative host, document actual deployment and DNS instructions instead. Record selected host, plan constraints and site visibility in PROGRESS.md.

### H3 — Domain and DNS

1. Confirm recommended primary domain `doughpamine.kitchen` and DNS provider/registrar. Use the apex, not an invented subdomain. Keep existing DNS/email records intact. The following steps are for GitHub Pages; adapt to the selected provider if H2 chose another host.
2. GitHub account Settings → Pages ([account domain verification](https://github.com/settings/pages)) → Add a domain; enter `doughpamine.kitchen`. Copy the exact TXT record name/value displayed by GitHub into the DNS provider and verify ownership. Keep the verification TXT. Never guess the token.
3. [Repository Pages settings](https://github.com/rmcleod8/doughpamine/settings/pages) → Custom domain → enter `doughpamine.kitchen` and Save. Configure apex DNS using either the GitHub-supported ALIAS/ANAME to `rmcleod8.github.io` if the DNS provider supports it, or the four current GitHub Pages A records below. Recheck the official documentation when implementing. Optionally add the documented AAAA records for IPv6. For www, use the CNAME below; GitHub Pages will redirect www/apex appropriately with correct configuration. Do not use an ordinary CNAME at the apex, wildcard records, or remove conflicting records without approval.

   | Type | Host | Target |
   |---|---|---|
   | A | @ | 185.199.108.153 |
   | A | @ | 185.199.109.153 |
   | A | @ | 185.199.110.153 |
   | A | @ | 185.199.111.153 |
   | CNAME | www | rmcleod8.github.io |

4. Verify with `dig +short A doughpamine.kitchen`, `dig +short CNAME www.doughpamine.kitchen`, and Pages UI. Enable Enforce HTTPS when available. Verify `curl -I https://doughpamine.kitchen/`, `curl -I https://www.doughpamine.kitchen/` and actual recipe pages; check redirects, canonical URLs, CSS/assets and JSON-LD image URLs. DNS/certificate issuance may be pending; report actual status. Custom Actions Pages publishing does not require a CNAME file.
5. If the owner wants the alternate domains active, set up HTTPS redirects `doughpamine.eat` → `doughpamine.kitchen` and `doughpamine.xyz` → `doughpamine.kitchen` using registrar/DNS-provider HTTP forwarding or an approved redirect service. Verify apex and www as configured, path/query preservation, no redirect loops, and valid HTTPS. Do not attach multiple unrelated custom domains to the same Pages project or assume a DNS CNAME performs a redirect. Optional; not a blocker for MVP.

### H4 — Physical device test

Provide a direct HTTPS sample recipe URL. Owner opens it on HomeView in Safari (or hands it off from iPhone), looks for native cooking mode, starts it, checks ingredients/instructions and any timer handling. Ask for observed results and screenshots if helpful, not credentials. Record version, URL, behavior and any issue. A successful HTTP request is not proof of native cooking compatibility.

### H5/H6 — Rules and submission credentials

After validation check has run, guide owner to repository Settings → Rules → Rulesets or Branches as supported, target main and select required check. Do not accidentally lock out sole maintainer. Under Settings → Actions → General → Workflow permissions, enable **Allow GitHub Actions to create and approve pull requests** only if required for the chosen workflow; workflow itself must never approve/merge. Resolve `rmcleod8` and any owner-confirmed additional household GitHub usernames to numeric user IDs via authenticated GitHub API/CLI, confirm them and configure allowlist on main. Do not rely on author names in submission body.

If automated PR CI requires approval, give owner exact Actions run/PR and instruction to approve workflow; verify run. If owner chooses smoother fully automated check triggering, guide creation of a GitHub App under developer settings, installation scoped only to cookbook repository, contents read/write and pull requests read/write; metadata read implicit. Use built-in token for issue comments. Store App ID as Actions variable and private key as Actions secret using GitHub UI/secure CLI, not chat, source files, or browser site. Generate short-lived installation tokens within workflow. Verify new PR validation without manual approval. No auto-merge.

### H7 — Everyday authoring test

On iPhone: visit `https://doughpamine.kitchen/import/` (or the verified deployment URL), paste an owner-approved recipe, review quantities/steps, submit, confirm prefilled GitHub issue, then follow PR link from issue comment. Check tests and preview. Owner merges. Verify recipe on production site and HomeView. Repeat update path and test conflicting revision. Document the normal workflow in README with actual links.

### H8–H10 — Migration and retirement

Owner exports CSV from appropriate Airtable view(s) with all recipe fields, supplies attachment files if needed, and confirms backup. Codex inspects locally and presents mapping/counts before actual write. Owner resolves flagged text, reviews migration PR, compares samples and checks HomeView. Only owner decides whether to archive Airtable. No deletion in scope. Keep original export accessible offline.

## 12. Acceptance criteria and test matrix

| Requirement | Evidence |
|---|---|
| Reproducible build | Clean checkout installs locked dependencies and tests/build passes |
| Data integrity | YAML/JSON validation, duplicate and invalid rejection, drafts omitted |
| Import accuracy | Fractions, ranges, group headings, count units, to-taste, ambiguity and numbered step fixtures; no dropped lines |
| Safe rendering | HTML/script injection remains inert, invalid paths and YAML rejected |
| Secure submission | Unlisted user rejected; no credentials in browser; payload bounded; stale revision and duplicate attempts handled |
| Review | PR created, required checks pass, no automatic merge |
| Publishing | Main merge triggers deployment; default/custom URLs and links pass |
| HomeView | Physical device evidence of native recipe mode and correct content |
| Mobile workflow | Owner can add/edit via iPhone without local CLI |
| Migration | All CSV rows reconciled, raw backup private, owner signs off |
| Cost | No new paid service required under selected GitHub plan and usage |

Definition of done: all M1–M5 exits met, README and runbook reflect actual deployment, tests pass, owner can author and cook, and external gates are verified or clearly documented as owner-approved exceptions. The repo and owned domains are known; credentials, actual access, hosting eligibility, DNS records, final primary domain selection and device results are not assumed. Preserve private visibility unless the owner explicitly authorizes a change. Codex must report unverified dependencies and changes to design.

## 13. Reference documentation

Original references checked 2026-12-12; Pages eligibility and apex DNS updated 2026-12-19. Recheck when implementing external integrations.
- WebKit: Safari on Apple HomeView — https://webkit.org/blog/18608/safari-on-apple-homeview/
- Schema.org Recipe — https://schema.org/Recipe
- GitHub prefilled issues — https://docs.github.com/en/issues/tracking-your-work-with-issues/using-issues/creating-an-issue
- GitHub Actions GITHUB_TOKEN behavior — https://docs.github.com/en/actions/concepts/security/github_token
- GitHub Actions settings — https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/enabling-features-for-your-repository/managing-github-actions-settings-for-a-repository
- Pages custom workflows — https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages
- Pages domain verification — https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/verifying-your-custom-domain-for-github-pages
- Pages domain management — https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site

- Pages availability by plan — https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages
- Pages public visibility and publishing source — https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site
- Cloudflare Pages private-repository alternative (only if approved) — https://developers.cloudflare.com/pages/get-started/git-integration/
