# Doughpamine progress

## 2026-12-19 · Initial inspection

- Read AGENTS.md and IMPLEMENTATION.md from the supplied archive, then extracted both and the unmodified seed after inspecting the existing repository.
- H1 · `ssh -T git@github.com` authenticated rmcleod8. `git clone git@github.com:rmcleod8/doughpamine.git` found no commits. `git ls-remote --symref origin` found no refs, local unborn HEAD is main. Anonymous GitHub repository API returned 404 alongside successful SSH access, consistent with a private repository. No gh installation or signed-in API session found. No visibility or setting changes.
- Use Python 3.12 in a local environment and locked Node packages. Initial URL for metadata is the GitHub Pages project path pending owner approval. Deployment, DNS and bulk migration remain gated. Begin with M1.

## M1 · Local proof and M2 publishing foundation

- Added versioned recipe schema, bounded safe YAML, allowlisted build, local fonts, static pages and JSON-LD. Shipped the cookie illustration as decorative art, independent of the seed's null image. The original YAML is unchanged.
- `make test build` passed 41 Python cases and verified all links, edit data and JSON-LD. `SITE_URL=https://example.org/ make build` passed at root. Rebuilt for the project path. `.venv/bin/ruff check publisher scripts tests` passed. Inspected local Chromium screenshots at 320, 390, 720 and 1440 widths. The 320px header and placeholder needed more room and were adjusted.
- Private validation and artifact workflow is read-only. Publishing requires main and both repository variables PUBLISH_ENABLED=true and PUBLISH_HOST=github-pages. Neither was set here. Native HomeView, hosting, branch rules, submission and migration gates remain unverified.

## M2 · Browser checks and release status

- Established main over SSH. `git ls-remote --symref origin HEAD refs/heads/main` confirmed HEAD is main at a89ed67 after the initial push. The SSH connection cannot read Actions outcomes or Pages settings.
- Added Chromium and mobile WebKit tests, including axe checks, search/navigation, print, 320–1280 px layout and JavaScript-disabled reading. Playwright 1.66.1 failed before page creation on macOS 14 (unsupported PushAPIEnabled in its frozen WebKit build). Pinned the compatible 1.60.0 runner. `make browser-test` passed all six tests on both engines in total. This is browser emulation, not physical HomeView or iPhone evidence.
- Remote Actions outcome, a manually authored recipe PR, owner merge, hosting choice (H2), domain (H3), physical test (H4) and main rules (H5) await external verification. The stable check is Cookbook validation.

## M3 · Local recipe importer

- Added TypeScript text, YAML and JSON adapters, a line-resolution queue, editable groups/amounts/steps/timers/source, revision-aware editing and preview with YAML export. The original input remains available in the editor. AJV compiles the same JSON Schema at build time under a no-eval policy. One shared set of validation cases is exercised by Python and Vitest.
- Browser checks include real YAML downloads, escaped text, reordering and draft handling. A network observer recorded zero requests from paste through preview and empty local and session storage. Editing preserves stable IDs. Adjusted narrow screen hints and paste height after visual review.
- `make test build` passed 48 TypeScript and 42 Python cases, type checking, generated links and JSON-LD. `make browser-test` passed 12 Chromium/mobile WebKit cases. Fixed two initial failures for NaN and Infinity being accepted as names. Aligned the axe Playwright peer version with the runner. Physical phone handoff remains H7.

## M4 · Local issue handoff and submission processor

- Implemented opt-in, bounded GitHub issue handoff and manual copy fallback. Three workflow jobs separate read-only inspection, branch and PR writes, and status comments. The submission and retry allowlists are empty pending H6. The public GitHub user API returned rmcleod8 ID 19917124. Confirm before enabling.
- Git operations in the workspace use SSH. The workflow uses GitHub's Git Data REST API with the built-in job token to create a tree, commit and new ref atomically, without forced updates or persisted checkout credentials. The preview runs in a temporary copy. No automated approval or merge.
- Six simulated submission tests passed, including live-author checks, stale revisions, intentional category moves, prior/conflicting PRs, interrupted branches and repeat comments. No real issue, PR or settings change. 50 TypeScript tests and 14 browser cases passed. actionlint 1.7.12 initially lacked support for the newer queue option. Used standard non-cancelling concurrency for each issue and recipe ID. Recheck the latest issue on manual retry if GitHub replaces a pending run.

## Release checks · 2026-12-19

- Pushed the M2–M4 code over SSH through 798ec49. At the visibility audit, `git ls-remote --symref origin` showed only main and HEAD. All four commits used a GitHub no-reply email. Reviewed the tracked file inventory and all 86 historical blobs, including the illustration's color and dimension metadata. No raw archive, personal contact details, private source exports or keys were identified. Gitleaks 8.30.1 reported no matches for full history or dist. This does not verify private GitHub issues, attachments, logs or discussion content. Asked the owner to check those before deciding on a public switch. No visibility, DNS, secrets or account changes made by Codex.
- A clean clone of 798ec49 installed locked dependencies and passed `make setup test build` with 48 Python and 50 TypeScript tests. `SITE_URL=https://example.org/ make browser-test` passed 14 checks. Project-path browser tests also passed all 14. actionlint and Ruff passed.
- The owner supplied an Airtable archive separately and explicitly requires the live site with the single seed first. The archive stays unopened outside Git. H4 remains a separate gate for migration.
- Owner reports no open issues or PRs and no apparent secrets in Actions. Closed items and their attachments included in final owner checklist. The owner is handling the visibility setting. Verify actual public status and private or public CI outcomes before declaring H2 complete.
- Replaced a seed-path assumption with round-trip coverage of the current recipe collection, preserved absent notes on edit, checked the update payload's base revision and adjusted the browser test path for Windows. Fixed TypeScript's recursive directory entry type narrowing. Re-ran `make test build` and `make browser-test` with 48 Python, 50 TypeScript and 14 browser checks passing.
- Owner made the repository public. Confirmed via GitHub API, default main, zero open or closed issues/PRs and Pages off. Rechecked Gitleaks across all five commits through 6f87d1e with no findings. Initial validation a89ed67 succeeded. Run 50500698896 at 798ec49 passed application tests but failed Playwright browser installation. Pin the validation runner to Ubuntu 24.04 for Playwright 1.60's supported Linux dependencies and verify the rerun. Publication remains gated.

## Airtable migration dry run

The updated owner handover confirms HTTPS deployment on doughpamine.kitchen and physical Home View handoff. The detailed device timer checks remain outstanding. Ran the offline ZIP migration with the supplied owner clarifications. Reconciled 23 source identities, one intentional exclusion and the existing seed. The private preview built 22 published recipes with validated links, edit data and JSON-LD. Owner review is required before a batch PR. No production changes were made.

Owner approved the staged migration as written. Prepared 21 additions and nine cover images on migration/airtable-cookbook. The build verified 22 published recipes, links and structured metadata. All 48 Python and 50 TypeScript tests passed. The initial browser run passed desktop and needed a local WebKit installation to run the phone checks.

## Migration released

Owner merged PR #2 at 012c15f. Pages run 50527506159 succeeded. Compared the production index, all 22 recipe pages, all 22 edit JSON files and all nine cover photos byte-for-byte with the validated build. All matched. The local WebKit rerun passed all 14 browser checks. Physical Home View sampling of migrated recipes and owner sign-off on archival remain open.

Owner confirmed the migrated Focaccia recipe works in Apple Home View.

## Shopping list feature · local implementation

Started the separate shopping-list feature after the Airtable migration and owner-confirmed Focaccia Home View sampling. Added recipe-page actions and basket count, static shopping-list route, client-side persisted selections and batch multipliers, conservative ingredient aggregation, exact pantry-name exclusions, manual items, checked state, plain-text share/copy/download, and clear confirmation. Preserves same-source units and displays unscaled qualifier notes explicitly. Added desktop and mobile browser coverage for aggregation, incompatible units, ranges, persistence, cross-tab updates, share fallbacks, download contents and clear confirmation.

`make test build` passed 50 TypeScript and 48 Python tests and generated/verified all 22 published recipes. `SITE_URL=https://doughpamine.kitchen/ make browser-test` passed 44 checks across Chromium and WebKit, including accessibility, viewport, delayed-load, retry, cross-tab and storage-failure cases. Astra's review is clear after fixing all reported issues. No production deployment or physical iPhone shopping-list acceptance has occurred.

Owner reports the shopping-list PR was opened and merged. GitHub SSH confirms `main` now points to merge commit `897db41df2e772236df7eb4cb84320de8309ca17`; feature commit `7d5f683` is included. After the owner ran the publishing workflow, production verification on 2026-12-19 confirmed `https://doughpamine.kitchen/shopping-list/` returns HTTP 200. The GitHub Pages project URL redirects to the custom domain. Next: physically test shopping-list use and sharing on iPhone and confirm Home View still works. The feature passed local unit/build and browser checks above; Astra's final code review is clear.

## Recipe import issue #1 investigation · December 19, 2026

Owner asked to fix the recipe import flow after issue #1 opened without a PR. Queried the public issue and Actions API: issue #1 was opened by `rmcleod8`, numeric GitHub user ID `19917124`; Actions run [50507143946](https://github.com/rmcleod8/doughpamine/actions/runs/50507143946) completed `inspect` successfully, while `submit` and `report` were skipped. Root cause confirmed: `config.yaml` had empty `submitter_ids` and `maintainer_ids`; inspect therefore marked the issue unauthorized, leaving submit not ready and report unauthorized. On branch `fix/recipe-import-owner-allowlist`, configured only the verified repository owner ID in both lists. This enables owner-authored issue submissions and owner-authorized manual retries; no additional household users are authorized. `make test build` passed (50 TypeScript, 48 Python; all 22 recipes validated and generated). The issue's original event cannot be replayed automatically: after this config change merges to main, manually run Actions → Import recipe with issue number `1`. Physical review of the recipe content and resulting PR remains required.
