# Doughpamine submission Worker

Local-only implementation. Nothing here is deployed or provisioned.

## Bindings and variables

- `SESSIONS`: Cloudflare KV binding for short-lived OAuth state, sessions and issue idempotency results.
- `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`: GitHub App user authorization credentials; store the secret as a Worker secret.
- `GITHUB_REDIRECT_URI`: exact registered callback, `https://api.doughpamine.kitchen/api/auth/callback`.
- `SITE_ORIGIN`: `https://doughpamine.kitchen` (the exact browser origin; used for CORS and CSRF checks).
- `AUTH_LIMITER`, `SUBMIT_LIMITER`: Cloudflare rate-limit bindings, configured before deployment.
- `ALLOWLIST_URL`: public generated JSON `{ "ids": [19917124] }`; fetched with `cache: no-store` and deny on fetch/parse failure.

GitHub App permissions: Issues: write only, plus implicit metadata read; install only on `rmcleod8/doughpamine`. User access tokens preserve the signed-in issue author. Do not grant Contents, Pull requests, Actions, administration or merge permissions. Tokens stay in KV and are not refreshed; sessions expire after eight hours.

## API contract

- `GET /api/auth/start`: redirects to GitHub App authorization using state and PKCE.
- `GET /api/auth/callback`: validates state, exchanges the code server-side, fetches `/user`, checks numeric ID, creates the session cookie and redirects to `/import/`.
- `GET /api/session`: `{authenticated:false}` or `{authenticated:true,authorized:boolean,user:{id,login},csrfToken?}`.
- `POST /api/issues`: JSON `{title,body,idempotencyKey}` from the configured site origin plus `X-CSRF-Token`; validates markers/version/recipe ID/title and size, then creates an issue. Returns `{issueUrl,issueNumber}`.
- `POST /api/logout`: requires `X-CSRF-Token`, invalidates the session and expires the cookie.

Create-issue requests are idempotent per user/key for the session lifetime. As KV is not a transactional lock, this only protects normal sequential network retries; Actions remains authoritative for duplicate recipe/PR conflicts.

The proposed dedicated origin is `https://api.doughpamine.kitchen`; it has not been approved or configured. There is no apex route or DNS proxy assumption. Browser responses allow only `SITE_ORIGIN`, explicitly allow credentials and handle only the required GET/POST preflight methods and `Content-Type`/`X-CSRF-Token` headers. The session cookie is Secure/HttpOnly/SameSite=Lax and host-only on the API hostname. The owner must approve adding the API hostname and Worker custom domain before deployment. Disable invocation logging or configure it to exclude headers, cookies, tokens, OAuth codes and request bodies.

Before deployment, configure both rate-limit bindings and verify current account limits. Worker testing is available without credentials using `node --test worker/test/*.test.js`.
