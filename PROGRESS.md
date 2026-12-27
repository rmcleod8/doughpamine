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

Owner asked to fix the recipe import flow after issue #1 opened without a PR. Queried the public issue and Actions API: issue #1 was opened by `rmcleod8`, numeric GitHub user ID `19917124`; Actions run [50507143946](https://github.com/rmcleod8/doughpamine/actions/runs/50507143946) completed `inspect` successfully, while `submit` and `report` were skipped. Root cause confirmed: `config.yaml` had empty `submitter_ids` and `maintainer_ids`; inspect therefore marked the issue unauthorized, leaving submit not ready and report unauthorized. On branch `fix/recipe-import-owner-allowlist`, configured only the verified repository owner ID in both lists. This enables owner-authored issue submissions and owner-authorized manual retries; no additional household users are authorized. The issue body validates and its isolated preview built and passed link/structured-data checks for 23 recipes. `make test build` passed (50 TypeScript, 48 Python; all 22 current recipes validated and generated). Commit `36a6160` is pushed. Open the review PR at https://github.com/rmcleod8/doughpamine/pull/new/fix/recipe-import-owner-allowlist. The issue's original event cannot be replayed automatically: after this config change merges to main, manually run Actions → Import recipe with issue number `1`. Physical review of the recipe content and resulting PR remains required.

Owner merged PR #4. The retry of Actions run `50507143946` attempt 2 passed `inspect`, failed during `submit`, and completed `report` with the generic stopped message. It created `recipe/1-sourdough-discard-cheez-its` at `838cfc907ae8f8bb6f871fbbb94e4f101d8d701d`, confirming repository content write access. The likely failure was GitHub's separate repository setting allowing `GITHUB_TOKEN` to create pull requests. Detailed logs were not accessible through the unauthenticated API (403: admin rights required). Owner reports enabling the setting and retrying successfully. Actions opened [PR #5](https://github.com/rmcleod8/doughpamine/pull/5) for issue #1; Cookbook validation run `50555454928` passed. Owner merged PR #5 at `aa88fe7ffe982264155d1ef950056861da449264`. Publish run `50555682176` succeeded. Verified on 2026-12-19 that the homepage and `https://doughpamine.kitchen/recipes/sourdough-discard-cheez-its/` both return HTTP 200. Owner chose to skip per-recipe physical Home View validation: imported recipes use the same schema, validated publisher, and generated recipe template. Continue to rely on automated checks and manual PR review; use device testing for changes to shared cooking integration rather than every new recipe.

## M5 · Family submission sign-in proposal and local implementation

Prepared `docs/family-submission-auth-design.md` and a local Cloudflare Worker implementation with GitHub App user authorization, PKCE and browser-bound state, short-lived server-side sessions, owner allowlist checks, exact-origin CORS, CSRF, rate-limit bindings, bounded issue payloads and idempotency. The importer supports authenticated issue submission, sign-out, expired/denied states and the manual issue fallback. `submission_api_origin` stays blank, so no auth API calls or new infrastructure are active. No GitHub App, Cloudflare resource, secret, DNS record, deployment or external account setting was created.

Local `make test build` passed (50 TypeScript, 11 Worker, 49 Python; 23 recipes validated and generated). The final Worker suite passed 12/12 after adding callback storage-failure coverage, and the complete Chromium/WebKit browser suite passed 56/56. Astra found no blockers for owner review with activation disabled. Owner decided to defer family sign-in because paid infrastructure is not worthwhile while the owner can submit recipes through the existing flow. Park this work for a future revisit; do not provision or activate paid services. The default API origin remains blank, no family users are authorized, and owner-authored issues plus Actions validation remain the active submission path. Other outstanding owner checks: H5 branch protection, H10 Airtable archive/retention, and physical iPhone shopping-list sharing. No activation or production acceptance is claimed.

## Owner update · recipe label, Airtable use and iPhone sharing

Owner requested the preview action be labelled “Add Recipe on GitHub”; the primary prefilled issue link and browser assertions now use that wording. Owner reports live recipe edits worked. Airtable is no longer in active use; leave its data and offline backup intact until the owner decides archive or deletion. On iPhone, the native Share action reported unavailable. The handler now falls back to copying after native share errors (except a user cancellation), then reports Download if clipboard access also fails. `make test build` passed (50 TypeScript, 12 Worker, 49 Python; 23 recipes validated/generated). `SITE_URL=https://doughpamine.kitchen/ make browser-test` passed 58/58 on Chromium and WebKit, including a simulated native-share failure and clipboard success. Physical iPhone verification remains open; no deployment occurred.

## iPhone share follow-up · December 19, 2026

Owner reports the merged share fallback is live but Safari says both native sharing and clipboard are unavailable. Verified the public JS asset contains the merged `navigator.share()` call and checked page headers; no `Permissions-Policy` header is present. Safari rejects the native call, but the failure name has not yet been observed. Follow-up code displays an immediate “Opening the share menu…” status and the API rejection name, then points to a separate Copy text tap instead of attempting clipboard after a failed native-share call. This avoids relying on the activation consumed by `navigator.share()` (see WebKit's user activation documentation). `make test build` passed and shopping-list browser tests passed 40/40 across desktop and phone profiles. These browser profiles do not reproduce iPhone Safari. The follow-up is not yet deployed; a physical iPhone check remains necessary.

## iPhone HTTPS confirmation · December 19, 2026

Owner reports the native iPhone share sheet works after opening the cookbook over `https://`; the earlier attempt used an HTTP session. Owner provided the resulting share text with the expected shopping-list title and grocery items. Physical iPhone sharing is now confirmed complete. No product change is needed to make the share sheet appear when the secure site URL is used. H5 branch protection and Airtable archive/delete decision remain open. The unmerged share diagnostic follow-up is optional and not needed for this fix.

## Recipe photo OCR · December 23, 2026

Resumed the local feature/recipe-photo-ocr branch at 48d7158. GitHub reported the existing repository is public and main is its default branch. Local review is available with `SITE_URL=https://doughpamine.kitchen/ make serve PORT=8017` at `http://127.0.0.1:8017/import/`.

The importer reads up to three photos sequentially in memory. It checks file signatures, pixel dimensions, byte limits and browser decode before preview. Pages can be enlarged, rotated, moved and removed. Recognition uses a same-origin, checksum-pinned English model and a dedicated Tesseract 7.0.0 worker whose initialization and recognition can both be cancelled. Users compare the original extraction, correct quantities and explicitly transfer text into the existing review flow. Family members can copy or download reviewed YAML for the owner. [Scanning guide and model provenance](docs/scanning-recipes.md)

The browser tests use synthetic images. They cover two-page ordering, exact printed fractions, temperature and bake time, confirmation before replacing pasted text, corrected Unicode text and schema-backed export, local-only requests, unchanged web storage, a blocked worker, retry and a 320-pixel layout. Earlier runs exposed a file-picker width override and accessible-name mismatches. Both were corrected. The first sandboxed browser run could not bind loopback and was rerun with loopback access. The changed Python files pass Ruff, changed TypeScript, CSS and bundling code pass Prettier, and actionlint passed. Repository-wide Ruff still reports the existing import order in tests/test_publisher.py.

`make test` passed 59 importer, 12 Worker and 49 Python tests. Both `SITE_URL=https://doughpamine.kitchen/ make browser-test` and `SITE_URL=https://rmcleod8.github.io/doughpamine/ make browser-test` built and checked 34 recipes and passed 64/64 browser checks each on Chromium and WebKit.

Pre-merge gate OCR-H1 remains open for a real printed card, handwriting and a rotated multi-page recipe. Compare the transcription with the originals and report any incorrect quantities after correction, whether page order is clear and whether Live Text/manual entry is sufficient for handwriting. Keep family photos on the review device. Physical iPhone camera/HEIC, family handoff and Home View checks remain pending. No production changes were made.

## OCR cleanup and iPhone Live Text · December 26, 2026

Owner reports merging OCR and trying it twice. On feature/ocr-text-cleanup, photo scans now produce an editable, cleaned copy alongside Original extraction. Cleanup removes list markers and invisible formatting, normalizes step labels and joins likely wrapped instructions while retaining quantities, Unicode fractions, ranges and page breaks. Live Text users can insert or paste into Recipe text and explicitly apply or undo the same cleanup. Raw recognition and clipboard contents stay on the device. The site uses the standard iOS text field and documents the system menu and Photos workflows.

Local make test build passed 61 importer, 12 Worker and 49 Python tests and verified 36 published recipes. Physical iPhone menu availability and accuracy on the owner's cards require device testing.
The full Chromium and mobile WebKit suite passed 66/66 checks, including Live Text-style paste, cleanup and undo without an OCR asset request.

A local Chromium scan of the owner-provided screenshot reproduced repeated bullet-to-letter errors and photo/rating text artifacts. Cleanup now removes repeated leading lowercase e markers in labeled equipment and ingredient lists and rejoins wrapped numbered instructions, including conditional continuations. Rescanning the same image produced five equipment lines, twelve ingredient lines and two instruction lines. Layout-mode experimentation still picked up sidebar noise, so the recognition mode is unchanged. The screenshot stayed outside Git. A visually checked excerpt in the ignored private directory parsed with twelve ingredients, two instructions, all four timing values and zero unresolved lines. The screenshot ends during the recipe. Updated make test build passed, including the new list-context and numbered-step regression tests.

## Single recipe input · December 26, 2026

The importer now places iPhone Live Text and Import from photo side by side above Recipe text. Successful photo extraction fills and focuses the shared field. Rescanning prompts before replacing a draft, and clearing a scan keeps the recipe text. Original extraction remains available for comparison. Confirmed the one-field layout with WebKit at 320, 390 and 1280 pixels and checked a real screenshot scan locally. The resulting field retained five equipment lines, twelve ingredients and two steps. `make test build` passed (63 importer, 12 Worker, 49 Python tests and 36 recipes). `SITE_URL=https://doughpamine.kitchen/ make browser-test` passed all 66 checks. Changes remain local.

Added a plain-text editing hint beside Recipe text and linked it to the field for screen readers. Verified the hint in the generated importer and ran make build successfully.

The import options now use a warm cream fill at rest. Renamed Start blank to Use recipe wizard. The build passed and mobile-width WebKit verified both default fills and entry into the structured editor.
