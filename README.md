# Doughpamine

A family cookbook built from Git. Each published recipe is readable without JavaScript, printable, and includes Schema.org Recipe JSON-LD for [Safari on HomeView](https://webkit.org/blog/18608/safari-on-apple-homeview/). Native cooking mode still requires a physical test.

## Cook or add a recipe

The initial GitHub Pages project address is `https://rmcleod8.github.io/doughpamine/`. See [PROGRESS.md](PROGRESS.md) for actual deployment status.

1. Search locally by title, tag, description or ingredient. Open a recipe to read or print. Choose **Edit recipe** to load its current revision.
2. Choose **Add recipe** for a new recipe. Paste a title, ingredients and instructions. Section headings, groups such as `Dough:`, and numbered instructions help. Canonical v1 YAML and JSON are also supported.
3. Place any uncertain lines in the correct section. Review every group, step, amount, time and temperature. The ingredient line as written is the public wording. Editing the line recalculates its structured fields. Leave missing values blank. Use **Keep as draft** for an incomplete recipe.
4. Preview. Copy or download YAML to keep a local copy. There is no autosave. The editor processes input on the device. Pasting and reviewing require no GitHub login.
5. When submission is enabled, **Open prefilled issue** sends the payload to GitHub. Sign in, check the issue and click **Submit new issue**. For long links or mobile failures, use **Copy issue body**, open a blank issue and paste the entire block. A recipe can be up to 128 KiB, plain text up to 1,200 lines of 4,000 characters, the issue block up to 60,000 UTF-8 bytes and the prefilled URL up to 7,200 characters.
6. Approved submitters get a link on the issue. Review the PR diff and private or repository-visible preview artifact. The owner checks and merges. If a revision is stale, reload the live recipe and reapply the edits.

For recipe cards and multi-page photos, see [Scanning a recipe](docs/scanning-recipes.md).

**Privacy.** On a public repository everyone can see proposals, issue bodies, draft files, attachments, commit history, workflow logs and approved original text. The website excludes drafts. Never submit sensitive content or raw exports. A prefilled URL can be retained in history. Original text is included only if explicitly selected.

## Run locally

Use [uv](https://docs.astral.sh/uv/) with Python 3.12 and Node 24 with npm. No credentials are needed.

```sh
make setup
make validate
make test
make build
make serve
```

Open the printed loopback URL. Set `PORT=8017` to change the port. Install test browsers with `make browsers`, then run `make browser-test`. On Linux, install Playwright system dependencies if needed. Use `SITE_URL=https://example.org/ make build` to test a root mount. Normal builds use the HTTPS URL and trailing slash in [config.yaml](config.yaml).

Without Make, run the following from the checkout. The separate browser test command starts its own local server.

```sh
uv sync --locked
npm ci --ignore-scripts
npm run build
npm run check
npm test
uv run --locked python -m publisher.data
uv run --locked python -m pytest -q
uv run --locked python -m publisher.build
uv run --locked python -m scripts.check_site
npx playwright install --only-shell chromium webkit
npm run test:browser
uv run --locked python -m scripts.serve
```

The Python publisher consumes the compiled importer in `.build/`. After editing TypeScript, run `npm run build` or `make build`. Generated `dist/` contains the only files appropriate for deployment. Never serve the checkout root.

## Maintain the cookbook

- Keep `recipes/<category>/<id>.yaml` aligned with the [schema](schemas/recipe.v1.schema.json). The permanent recipe URL uses only the ID. Include all quantities as written. Do not select a single time for a range. Images are referenced local JPEG, PNG or WebP files under `images/`. Only approved text belongs in `sources/`. Unreferenced images, raw source files and drafts stay out of the site.
- **Cookbook validation** runs on main and pull requests with read-only permissions. Review the `cookbook-preview` artifact. When available, require this check and an up-to-date PR on main. Prevent deletions and force pushes. A solo owner can merge after review without requiring a second person.
- **Import recipe** is deny-by-default. After H6, add owner-approved immutable numeric GitHub IDs to `submitter_ids` and authorized retry IDs to `maintainer_ids` on main. Verify usernames with `gh api users/USERNAME --jq .id`. Enable Issues and, if necessary, [Actions → General → Workflow permissions](https://github.com/rmcleod8/doughpamine/settings/actions) → **Allow GitHub Actions to create and approve pull requests**. The workflow only opens PRs. For a token-generated PR, a maintainer may need to [approve validation runs](https://docs.github.com/en/actions/concepts/security/github_token) in the merge box.
- To retry an open issue, go to **Actions → Import recipe → Run workflow**, choose `main` and enter its issue number. The workflow rechecks the live issue, current main, allowlist, recipe revision and competing PRs. It can resume an identical interrupted branch. It never force-pushes. Merging the PR closes the issue. For explicit rejection, close the PR and close the issue as not planned.
- **Publish cookbook** defaults off. After hosting and public content approval, select **GitHub Actions** in [Pages settings](https://github.com/rmcleod8/doughpamine/settings/pages). In [Actions variables](https://github.com/rmcleod8/doughpamine/settings/variables/actions) set `PUBLISH_HOST` to `github-pages` and `PUBLISH_ENABLED` to `true`. Run **Actions → Publish cookbook → Run workflow → main**. Future main pushes rebuild and deploy. Verify HTTPS, the homepage, search and the recipe path. To roll back, revert the offending change in a reviewed PR and redeploy from main.
- Keep all migration exports, backups and private reports outside Git. Do not import the household archive before the owner’s live-site and device gates. Never delete Airtable automatically.

See the [owner runbook](IMPLEMENTATION.md), [illustration provenance](docs/illustration.md) and [verification log](PROGRESS.md).
