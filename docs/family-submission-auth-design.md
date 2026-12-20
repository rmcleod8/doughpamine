# Family recipe submission sign-in design

**Status:** proposal for owner review; no GitHub App, Worker, KV namespace, secret, or external resource has been created.

## Goal and current baseline

Keep the cookbook public and static on GitHub Pages. Let an authorized family member sign in with GitHub and submit a recipe without needing repository write access. Keep the existing GitHub Actions validator and issue-to-PR processor as the final authorization and validation boundary. The owner continues to review and merge each recipe PR manually.

The current flow works for the repository owner: the browser opens a prefilled GitHub issue, the `Import recipe` workflow verifies the live issue author against numeric IDs in `config.yaml`, validates the payload, and opens a PR. The owner ID is `19917124`; family IDs must be explicitly added by the owner. Do not replace or weaken the Actions check.

## Proposed architecture

1. **Static site:** retain GitHub Pages and the existing text-first importer. Add “Sign in with GitHub”, session status, sign-out and a clear “Import recipe” action. Public browsing remains anonymous.
2. **GitHub App:** register a GitHub App for Doughpamine with only **Issues: write** permission and install it only on `rmcleod8/doughpamine`. Metadata read is implicit. Do not grant Contents, Pull requests, Actions, administration or merge permissions.
3. **Cloudflare Worker:** use the GitHub App’s user authorization flow. The Worker handles OAuth start/callback and creates issues through a GitHub App **user access token**, which attributes the issue to the signed-in GitHub user. GitHub documents that user access tokens act on behalf of the user and are limited by both the App permissions and the user’s permissions. Do not use an installation token for user-submitted issues because that attributes the issue to the App.
4. **Authorization:** after exchanging the code, the Worker obtains the user’s numeric ID from GitHub’s authenticated `/user` endpoint and checks it against the owner-controlled `submitter_ids` list. The Worker denies by default. The Actions workflow independently checks the actual issue author ID against `config.yaml`; authorization in the Worker alone never permits a PR.
5. **Allowlist source:** keep `config.yaml` as the source of truth. Generate a small public JSON file from `submitter_ids` during the site build. The Worker reads that file from the canonical production origin without caching, and denies if it cannot load or validate it. IDs are already visible in the public repository and are identifiers, not credentials. Actions remains authoritative if CDN propagation briefly differs.
6. **Issue creation:** the browser posts the structured payload to a proposed Worker custom domain at `api.doughpamine.kitchen` only after an explicit click. The built-in API origin setting remains blank until the owner approves and deploys that service. The Worker accepts requests only from the exact site origin, uses explicit credentialed CORS (no wildcard), verifies session, CSRF token, content type, byte limit, schema version, operation, recipe ID and title, then creates the issue with a machine-readable marker and recipe JSON. The session cookie is Secure, HttpOnly, SameSite=Lax and host-only on the API hostname. The existing Actions processor remains the authority for full recipe-schema validation and preview before it creates a PR. The Worker never accepts a user-supplied author ID or repository name.

The current apex DNS is DNS-only. Do not assume it can route Worker requests or proxy it without owner approval. Register `api.doughpamine.kitchen` as a Worker custom domain only after the owner approves its DNS and deployment setup. The site-to-API calls are cross-origin but same-site: use exact-origin credentialed CORS and a host-only cookie on the API host. Do not change apex DNS or proxy settings for this feature.

GitHub’s REST API supports GitHub App user access tokens for actions on behalf of a user, including issue creation, and attributes those actions to that user. The token’s capabilities are the intersection of App and user access. See [GitHub App user access tokens](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-user-access-token-for-a-github-app) and [acting on behalf of a user](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/authenticating-with-a-github-app-on-behalf-of-a-user).

## Session and request security

- Use OAuth `state` and PKCE; bind the callback to the login attempt and expire state quickly.
- Store the GitHub token only in Worker-side session storage. Return a random opaque session ID in a `__Host-` cookie with `Secure`, `HttpOnly`, `Path=/`, `SameSite=Lax`, and a short expiry. Never put access or refresh tokens in HTML, JavaScript, local storage, URLs or logs.
- Start with an eight-hour session aligned to GitHub App user-token expiry. Do not retain a six-month refresh token in the first release; require sign-in again after expiry. This reduces secret lifetime and session complexity.
- Rotate the session ID after authentication; invalidate the session on sign-out, token expiry or removal from the allowlist. Recheck allowlist membership on every write.
- Require exact-origin credentialed CORS and a per-session CSRF token for issue creation; do not enable wildcard CORS. Explicitly handle OPTIONS preflight for only required methods and headers.
- Rate-limit login and issue creation. Bound request bytes and field lengths before parsing. The current Worker checks the payload envelope and recipe identity; Actions performs the full schema validation and isolated build. Treat all issue data as untrusted in Actions.
- Disable Worker invocation logging or configure it to exclude authorization headers, OAuth codes, cookies, tokens and recipe bodies. Use generic user-facing failures and a correlation ID for server logs.
- Keep Worker secrets in Cloudflare’s secret store. Keep the current Actions workflow limited to its per-job permissions; it alone creates recipe branches and PRs. Neither the Worker nor the GitHub App can modify source files, create PRs, approve checks or merge.

Cloudflare Workers KV is proposed only for short-lived OAuth state and sessions; it is not recipe storage or a general application database. The current Cloudflare documentation lists a free tier and metered paid usage; the paid Workers plan currently starts at $5/month, and KV has daily free quotas. Verify the account’s current plan, limits and projected usage immediately before provisioning. See [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/) and [Workers KV pricing](https://developers.cloudflare.com/kv/platform/pricing/).

## Implementation sequence

1. Build and test a Worker locally with no deployment credentials: OAuth state/PKCE, callback/token exchange, allowlist lookup, session CRUD, CSRF-protected issue creation and logout. Keep the production API origin configuration blank.
2. Add tests for invalid state, callback replay, PKCE mismatch, unauthorized numeric ID, stale/removed authorization, CSRF, wrong origin, oversized/malformed payload, token expiry, GitHub API failure, rate limiting and secret redaction.
3. Add browser tests for anonymous browse, sign-in prompt, authorized/unauthorized states, import, retry after session expiry and sign-out. Keep a manual copy-to-GitHub issue fallback.
4. Run static analysis and security review. Confirm the Worker never receives repository write permissions and the Actions author-ID check still blocks a direct issue from an unapproved user.
5. Present the concrete GitHub App permission screen, repository installation scope, Cloudflare resource/storage needs, current costs and exact setup path to the owner.
6. Only after approval: register/install the App, create the Worker and KV namespace, set secrets through the provider UI/CLI, deploy, and run the end-to-end iPhone acceptance flow. Never ask the owner to paste credentials into chat.

## Owner gates and open choices

- Approval to create/install a GitHub App with Issues: write on this one repository.
- Approval to create a Cloudflare Worker and KV namespace after reviewing current account limits and cost.
- Confirmation of which numeric GitHub IDs to authorize. The owner remains the only submitter until additional IDs are confirmed and merged to `config.yaml`.
- Confirm whether a user who is removed from the allowlist should immediately lose an existing session (proposed: yes; check on each write).

No new infrastructure or app is provisioned by this document.
