import test from "node:test";
import assert from "node:assert/strict";
import app from "../src/index.js";

class KV {
  values = new Map();
  async get(key) {
    return this.values.get(key) ?? null;
  }
  async put(key, value) {
    this.values.set(key, value);
  }
  async delete(key) {
    this.values.delete(key);
  }
}

const env = () => ({
  SESSIONS: new KV(),
  SITE_ORIGIN: "https://doughpamine.kitchen",
  ALLOWLIST_URL: "https://doughpamine.kitchen/data/submission-allowlist.json",
  GITHUB_CLIENT_ID: "client",
  GITHUB_CLIENT_SECRET: "secret",
  GITHUB_REDIRECT_URI: "https://doughpamine.kitchen/api/auth/callback",
  AUTH_LIMITER: { limit: async () => ({ success: true }) },
  SUBMIT_LIMITER: { limit: async () => ({ success: true }) },
});
const recipeBody = () => {
  const data = {
    version: 1,
    operation: "create",
    recipe: { id: "test-recipe" },
  };
  return `<!-- doughpamine:recipe:v1 -->\n\x60\x60\x60json\n${JSON.stringify(data)}\n\x60\x60\x60\n<!-- /doughpamine:recipe -->`;
};
const cookieHeader = (id) => `__Host-doughpamine_session=${id}`;
async function session(e, authorized = true) {
  const id = "a".repeat(64),
    csrf = "b".repeat(64);
  await e.SESSIONS.put(
    `session:${id}`,
    JSON.stringify({
      token: "ghu_test",
      userId: authorized ? 19917124 : 999,
      login: "family",
      csrf,
      expiresAt: Date.now() + 3600000,
    }),
  );
  return { id, csrf };
}

test("anonymous session returns unauthenticated", async () => {
  const e = env();
  const response = await app.fetch(
    new Request("https://doughpamine.kitchen/api/session"),
    e,
  );
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { authenticated: false });
});

test("OAuth start returns a mutable redirect and creates browser-bound PKCE state", async () => {
  const e = env();
  const response = await app.fetch(
    new Request("https://api.doughpamine.kitchen/api/auth/start"),
    e,
  );
  assert.equal(response.status, 302);
  const location = new URL(response.headers.get("location"));
  assert.equal(location.origin, "https://github.com");
  assert.equal(location.searchParams.get("code_challenge_method"), "S256");
  assert.match(response.headers.get("set-cookie"), /__Host-doughpamine_oauth=/);
  assert.ok(
    await e.SESSIONS.get(`oauth:${location.searchParams.get("state")}`),
  );
});

test("credentialed CORS allows only the configured site origin", async () => {
  const e = env();
  const allowed = await app.fetch(
    new Request("https://api.doughpamine.kitchen/api/session", {
      headers: { origin: e.SITE_ORIGIN },
    }),
    e,
  );
  assert.equal(
    allowed.headers.get("access-control-allow-origin"),
    e.SITE_ORIGIN,
  );
  assert.equal(allowed.headers.get("access-control-allow-credentials"), "true");
  const denied = await app.fetch(
    new Request("https://api.doughpamine.kitchen/api/session", {
      headers: { origin: "https://evil.example" },
    }),
    e,
  );
  assert.equal(denied.headers.get("access-control-allow-origin"), null);
  const preflight = await app.fetch(
    new Request("https://api.doughpamine.kitchen/api/issues", {
      method: "OPTIONS",
      headers: {
        origin: e.SITE_ORIGIN,
        "access-control-request-method": "POST",
        "access-control-request-headers": "content-type,x-csrf-token",
      },
    }),
    e,
  );
  assert.equal(preflight.status, 204);
  assert.equal(
    preflight.headers.get("access-control-allow-origin"),
    e.SITE_ORIGIN,
  );
});

test("OAuth callback binds state to cookie and clears cookie on mismatch", async () => {
  const e = env(),
    state = "a".repeat(64);
  await e.SESSIONS.put(
    `oauth:${state}`,
    JSON.stringify({ verifier: "verifier" }),
  );
  const response = await app.fetch(
    new Request(
      `https://doughpamine.kitchen/api/auth/callback?state=${state}&code=opaque`,
      { headers: { cookie: `__Host-doughpamine_oauth=${"b".repeat(64)}` } },
    ),
    e,
  );
  assert.equal(response.status, 400);
  assert.match(
    response.headers.get("set-cookie"),
    /__Host-doughpamine_oauth=;.*Max-Age=0/,
  );
  assert.ok(await e.SESSIONS.get(`oauth:${state}`));
});

test("OAuth callback rejects replay after consuming state and clears cookie", async () => {
  const e = env(),
    state = "c".repeat(64);
  const response = await app.fetch(
    new Request(
      `https://doughpamine.kitchen/api/auth/callback?state=${state}&code=opaque`,
      { headers: { cookie: `__Host-doughpamine_oauth=${state}` } },
    ),
    e,
  );
  assert.equal(response.status, 400);
  assert.match(
    response.headers.get("set-cookie"),
    /__Host-doughpamine_oauth=;.*Max-Age=0/,
  );
});

test("callback storage failures are handled and clear the transaction cookie", async () => {
  const e = env();
  e.SESSIONS.get = async () => {
    throw new Error("KV unavailable");
  };
  const state = "f".repeat(64);
  const response = await app.fetch(
    new Request(
      `https://api.doughpamine.kitchen/api/auth/callback?state=${state}&code=opaque`,
      { headers: { cookie: `__Host-doughpamine_oauth=${state}` } },
    ),
    e,
  );
  assert.equal(response.status, 503);
  assert.match(
    response.headers.get("set-cookie"),
    /__Host-doughpamine_oauth=;.*Max-Age=0/,
  );
});

test("OAuth exchange is form encoded and restricted to the Doughpamine repository", async (t) => {
  const e = env(),
    state = "d".repeat(64),
    calls = [];
  await e.SESSIONS.put(
    `oauth:${state}`,
    JSON.stringify({ verifier: "pkce-verifier" }),
  );
  const original = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    calls.push({ url, init });
    if (url === "https://github.com/login/oauth/access_token")
      return Response.json({ access_token: "ghu_short", expires_in: 3600 });
    if (url === "https://api.github.com/user")
      return Response.json({ id: 19917124, login: "rmcleod8" });
    if (url === e.ALLOWLIST_URL) return Response.json({ ids: [19917124] });
    throw new Error("unexpected request");
  };
  t.after(() => {
    globalThis.fetch = original;
  });
  const response = await app.fetch(
    new Request(
      `https://api.doughpamine.kitchen/api/auth/callback?state=${state}&code=opaque-code`,
      { headers: { cookie: `__Host-doughpamine_oauth=${state}` } },
    ),
    e,
  );
  assert.equal(response.status, 303);
  assert.equal(
    response.headers.get("location"),
    "https://doughpamine.kitchen/import/",
  );
  const exchange = calls[0].init;
  assert.equal(
    exchange.headers["content-type"],
    "application/x-www-form-urlencoded",
  );
  const form = new URLSearchParams(exchange.body);
  assert.equal(form.get("repository_id"), "1503307716");
  assert.equal(form.get("code_verifier"), "pkce-verifier");
});

test("denied callback redirects to the site and clears the OAuth cookie", async (t) => {
  const e = env(),
    state = "e".repeat(64),
    original = globalThis.fetch;
  await e.SESSIONS.put(
    `oauth:${state}`,
    JSON.stringify({ verifier: "pkce-verifier" }),
  );
  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url === "https://github.com/login/oauth/access_token")
      return Response.json({ access_token: "ghu_short", expires_in: 3600 });
    if (url === "https://api.github.com/user")
      return Response.json({ id: 999, login: "not-allowed" });
    if (url === e.ALLOWLIST_URL) return Response.json({ ids: [19917124] });
    throw new Error("unexpected request");
  };
  t.after(() => {
    globalThis.fetch = original;
  });
  const response = await app.fetch(
    new Request(
      `https://api.doughpamine.kitchen/api/auth/callback?state=${state}&code=opaque-code`,
      { headers: { cookie: `__Host-doughpamine_oauth=${state}` } },
    ),
    e,
  );
  assert.equal(response.status, 303);
  assert.equal(
    response.headers.get("location"),
    "https://doughpamine.kitchen/import/?auth=denied",
  );
  assert.match(
    response.headers.get("set-cookie"),
    /__Host-doughpamine_oauth=;.*Max-Age=0/,
  );
});

test("session distinguishes authenticated but unauthorized user", async (t) => {
  const e = env(),
    s = await session(e, false);
  const original = globalThis.fetch;
  globalThis.fetch = async () => Response.json({ ids: [19917124] });
  t.after(() => {
    globalThis.fetch = original;
  });
  const response = await app.fetch(
    new Request("https://doughpamine.kitchen/api/session", {
      headers: { cookie: cookieHeader(s.id) },
    }),
    e,
  );
  assert.deepEqual(await response.json(), {
    authenticated: true,
    authorized: false,
    user: { id: 999, login: "family" },
  });
});

test("issue POST enforces CSRF and rejects invalid body before GitHub", async (t) => {
  const e = env(),
    s = await session(e),
    original = globalThis.fetch;
  globalThis.fetch = async () => Response.json({ ids: [19917124] });
  t.after(() => {
    globalThis.fetch = original;
  });
  const body = JSON.stringify({
    title: "Recipe · create test-recipe",
    body: recipeBody(),
    idempotencyKey: crypto.randomUUID(),
  });
  const noCsrf = await app.fetch(
    new Request("https://doughpamine.kitchen/api/issues", {
      method: "POST",
      headers: {
        cookie: cookieHeader(s.id),
        origin: e.SITE_ORIGIN,
        "content-type": "application/json",
      },
      body,
    }),
    e,
  );
  assert.equal(noCsrf.status, 403);
  const badBody = await app.fetch(
    new Request("https://doughpamine.kitchen/api/issues", {
      method: "POST",
      headers: {
        cookie: cookieHeader(s.id),
        origin: e.SITE_ORIGIN,
        "content-type": "application/json",
        "x-csrf-token": s.csrf,
      },
      body: JSON.stringify({
        title: "wrong",
        body: "bad",
        idempotencyKey: crypto.randomUUID(),
      }),
    }),
    e,
  );
  assert.equal(badBody.status, 400);
});

test("authorized issue creation uses the user's token and retries idempotently", async (t) => {
  const e = env(),
    s = await session(e),
    original = globalThis.fetch;
  let creates = 0;
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (url === e.ALLOWLIST_URL) return Response.json({ ids: [19917124] });
    if (url === "https://api.github.com/repos/rmcleod8/doughpamine/issues") {
      creates += 1;
      assert.equal(init.headers.authorization, "Bearer ghu_test");
      return Response.json({
        number: 12,
        html_url: "https://github.com/rmcleod8/doughpamine/issues/12",
      });
    }
    throw new Error("unexpected request");
  };
  t.after(() => {
    globalThis.fetch = original;
  });
  const payload = JSON.stringify({
    title: "Recipe · create test-recipe",
    body: recipeBody(),
    idempotencyKey: "a".repeat(36),
  });
  const makeRequest = () =>
    new Request("https://api.doughpamine.kitchen/api/issues", {
      method: "POST",
      headers: {
        cookie: cookieHeader(s.id),
        origin: e.SITE_ORIGIN,
        "content-type": "application/json",
        "x-csrf-token": s.csrf,
      },
      body: payload,
    });
  const first = await app.fetch(makeRequest(), e);
  const second = await app.fetch(makeRequest(), e);
  assert.equal(first.status, 201);
  assert.deepEqual(await second.json(), {
    issueNumber: 12,
    issueUrl: "https://github.com/rmcleod8/doughpamine/issues/12",
  });
  assert.equal(creates, 1);
});

test("logout invalidates the session and requires the site origin plus CSRF", async () => {
  const e = env(),
    s = await session(e);
  const denied = await app.fetch(
    new Request("https://api.doughpamine.kitchen/api/logout", {
      method: "POST",
      headers: {
        cookie: cookieHeader(s.id),
        origin: "https://evil.example",
        "x-csrf-token": s.csrf,
      },
    }),
    e,
  );
  assert.equal(denied.status, 403);
  const allowed = await app.fetch(
    new Request("https://api.doughpamine.kitchen/api/logout", {
      method: "POST",
      headers: {
        cookie: cookieHeader(s.id),
        origin: e.SITE_ORIGIN,
        "x-csrf-token": s.csrf,
      },
    }),
    e,
  );
  assert.equal(allowed.status, 200);
  assert.equal(await e.SESSIONS.get(`session:${s.id}`), null);
  assert.match(allowed.headers.get("set-cookie"), /Max-Age=0/);
});
