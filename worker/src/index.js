const REPO = "rmcleod8/doughpamine";
const MARKER = "<!-- doughpamine:recipe:v1 -->";
const CLOSE = "<!-- /doughpamine:recipe -->";
const MAX_BYTES = 60000;
const SESSION_SECONDS = 8 * 60 * 60;
const STATE_SECONDS = 5 * 60;

const json = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...headers,
    },
  });
const fail = (status, message, headers = {}) =>
  json({ error: message }, status, headers);
const b64url = (bytes) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
const random = (n = 32) => crypto.getRandomValues(new Uint8Array(n));
const hex = (bytes) =>
  [...bytes].map((v) => v.toString(16).padStart(2, "0")).join("");
const cookie = (request, name) =>
  (request.headers.get("cookie") || "")
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(name + "="))
    ?.slice(name.length + 1);
const sessionCookie = (id, maxAge) =>
  `__Host-doughpamine_session=${id}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`;
const clearCookie = () => sessionCookie("", 0);
const oauthCookie = (state) =>
  `__Host-doughpamine_oauth=${state}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${STATE_SECONDS}`;
const clearOauthCookie = () =>
  `__Host-doughpamine_oauth=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0`;
function callbackResponse(response) {
  const headers = new Headers(response.headers);
  headers.append("set-cookie", clearOauthCookie());
  headers.set("cache-control", "no-store");
  return new Response(response.body, { status: response.status, headers });
}

async function allowlisted(env, id) {
  const response = await fetch(env.ALLOWLIST_URL, {
    cache: "no-store",
    redirect: "manual",
    headers: { accept: "application/json" },
  });
  if (!response.ok) throw new Error("allowlist unavailable");
  const data = await response.json();
  return (
    Array.isArray(data.ids) &&
    data.ids.every((value) => Number.isSafeInteger(value) && value > 0) &&
    data.ids.includes(id)
  );
}

async function github(path, token, init = {}) {
  return fetch(`https://api.github.com${path}`, {
    ...init,
    redirect: "manual",
    headers: {
      accept: "application/vnd.github+json",
      authorization: `Bearer ${token}`,
      "x-github-api-version": "2022-11-28",
      "user-agent": "Doughpamine-Recipe-Importer",
      ...(init.body ? { "content-type": "application/json" } : {}),
      ...init.headers,
    },
  });
}

async function sessionFor(request, env) {
  const id = cookie(request, "__Host-doughpamine_session");
  if (!id || !/^[a-f0-9]{64}$/.test(id)) return null;
  const raw = await env.SESSIONS.get(`session:${id}`);
  if (!raw) return null;
  const session = JSON.parse(raw);
  if (
    !Number.isSafeInteger(session.userId) ||
    session.expiresAt <= Date.now()
  ) {
    await env.SESSIONS.delete(`session:${id}`);
    return null;
  }
  return { ...session, id };
}

function sameOrigin(request, env) {
  return request.headers.get("origin") === env.SITE_ORIGIN;
}
function cors(response, request, env) {
  if (request.headers.get("origin") !== env.SITE_ORIGIN) return response;
  response.headers.set("access-control-allow-origin", env.SITE_ORIGIN);
  response.headers.set("access-control-allow-credentials", "true");
  response.headers.set("vary", "Origin");
  return response;
}

async function authenticated(request, env, csrf = false) {
  const session = await sessionFor(request, env);
  if (!session)
    return { error: fail(401, "Sign in with an authorized GitHub account.") };
  if (!(await allowlisted(env, session.userId))) {
    await env.SESSIONS.delete(`session:${session.id}`);
    return {
      error: fail(
        403,
        "This GitHub account is not authorized to submit recipes.",
        { "set-cookie": clearCookie() },
      ),
    };
  }
  if (
    csrf &&
    (!sameOrigin(request, env) ||
      request.headers.get("x-csrf-token") !== session.csrf)
  ) {
    return { error: fail(403, "Request could not be verified.") };
  }
  return { session };
}

async function login(env) {
  const state = hex(random());
  const verifier = b64url(random(48));
  const challenge = b64url(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)),
  );
  await env.SESSIONS.put(`oauth:${state}`, JSON.stringify({ verifier }), {
    expirationTtl: STATE_SECONDS,
  });
  const url = new URL("https://github.com/login/oauth/authorize");
  url.searchParams.set("client_id", env.GITHUB_CLIENT_ID);
  url.searchParams.set("redirect_uri", env.GITHUB_REDIRECT_URI);
  url.searchParams.set("state", state);
  url.searchParams.set("code_challenge", challenge);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("allow_signup", "false");
  return new Response(null, {
    status: 302,
    headers: {
      location: url.href,
      "set-cookie": oauthCookie(state),
      "cache-control": "no-store",
    },
  });
}

async function callback(request, env) {
  const url = new URL(request.url);
  const state = url.searchParams.get("state") || "";
  const code = url.searchParams.get("code") || "";
  if (
    !/^[a-f0-9]{64}$/.test(state) ||
    cookie(request, "__Host-doughpamine_oauth") !== state ||
    code.length < 1 ||
    code.length > 200 ||
    /[\u0000-\u0020\u007f]/.test(code)
  )
    return callbackResponse(fail(400, "Sign-in could not be completed."));
  const stateKey = `oauth:${state}`;
  const stateData = await env.SESSIONS.get(stateKey);
  if (!stateData)
    return callbackResponse(fail(400, "Sign-in expired. Please try again."));
  await env.SESSIONS.delete(stateKey);
  const { verifier } = JSON.parse(stateData);
  const tokenForm = new URLSearchParams({
    client_id: env.GITHUB_CLIENT_ID,
    client_secret: env.GITHUB_CLIENT_SECRET,
    code,
    redirect_uri: env.GITHUB_REDIRECT_URI,
    code_verifier: verifier,
    repository_id: "1503307716",
  });
  const tokenResponse = await fetch(
    "https://github.com/login/oauth/access_token",
    {
      method: "POST",
      redirect: "manual",
      headers: {
        accept: "application/json",
        "content-type": "application/x-www-form-urlencoded",
      },
      body: tokenForm.toString(),
    },
  );
  if (!tokenResponse.ok)
    return callbackResponse(
      fail(502, "GitHub sign-in failed. Please try again."),
    );
  const tokenData = await tokenResponse.json();
  const token = tokenData.access_token;
  const tokenLifetime = tokenData.expires_in;
  if (
    typeof token !== "string" ||
    !token.startsWith("ghu_") ||
    token.length > 4096 ||
    !Number.isSafeInteger(tokenLifetime) ||
    tokenLifetime <= 0
  )
    return callbackResponse(
      fail(502, "GitHub sign-in failed. Please try again."),
    );
  const userResponse = await github("/user", token);
  if (!userResponse.ok)
    return callbackResponse(
      fail(502, "GitHub sign-in failed. Please try again."),
    );
  const user = await userResponse.json();
  if (!Number.isSafeInteger(user.id) || !(await allowlisted(env, user.id)))
    return callbackResponse(
      new Response(null, {
        status: 303,
        headers: { location: env.SITE_ORIGIN + "/import/?auth=denied" },
      }),
    );
  const id = hex(random());
  const csrf = hex(random());
  const sessionSeconds = Math.min(SESSION_SECONDS, tokenLifetime);
  const expiresAt = Date.now() + sessionSeconds * 1000;
  await env.SESSIONS.put(
    `session:${id}`,
    JSON.stringify({
      token,
      userId: user.id,
      login: user.login,
      csrf,
      expiresAt,
    }),
    { expirationTtl: sessionSeconds },
  );
  const response = new Response(null, {
    status: 303,
    headers: {
      location: env.SITE_ORIGIN + "/import/",
      "set-cookie": sessionCookie(id, sessionSeconds),
      "cache-control": "no-store",
    },
  });
  return callbackResponse(response);
}

async function createIssue(request, env, session) {
  if (
    !sameOrigin(request, env) ||
    request.headers.get("x-csrf-token") !== session.csrf
  )
    return fail(403, "Request could not be verified.");
  if (
    !/^application\/json(?:;|$)/i.test(
      request.headers.get("content-type") || "",
    )
  )
    return fail(415, "Expected JSON.");
  const declared = Number(request.headers.get("content-length") || 0);
  if (declared > MAX_BYTES + 4096)
    return fail(413, "Recipe submission is too large.");
  const reader = request.body?.getReader();
  if (!reader) return fail(400, "Invalid recipe submission.");
  const chunks = [];
  let received = 0;
  while (true) {
    const item = await reader.read();
    if (item.done) break;
    received += item.value.byteLength;
    if (received > MAX_BYTES + 4096) {
      await reader.cancel();
      return fail(413, "Recipe submission is too large.");
    }
    chunks.push(item.value);
  }
  const combined = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  const text = new TextDecoder("utf-8", { fatal: true }).decode(combined);
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return fail(400, "Invalid recipe submission.");
  }
  if (
    !data ||
    typeof data.title !== "string" ||
    typeof data.body !== "string" ||
    typeof data.idempotencyKey !== "string" ||
    !/^[a-f0-9-]{36,64}$/i.test(data.idempotencyKey)
  )
    return fail(400, "Invalid recipe submission.");
  if (new TextEncoder().encode(data.body).byteLength > MAX_BYTES)
    return fail(413, "Recipe submission is too large.");
  const lines = data.body.replaceAll("\r\n", "\n").split("\n");
  const open = lines.indexOf(MARKER),
    close = lines.indexOf(CLOSE);
  if (
    open < 0 ||
    close <= open + 3 ||
    lines.lastIndexOf(MARKER) !== open ||
    lines.lastIndexOf(CLOSE) !== close ||
    lines[open + 1] !== "\x60\x60\x60json" ||
    lines[close - 1] !== "\x60\x60\x60"
  )
    return fail(400, "Invalid recipe submission.");
  let payload;
  try {
    payload = JSON.parse(lines.slice(open + 2, close - 1).join("\n"));
  } catch {
    return fail(400, "Invalid recipe submission.");
  }
  if (
    payload.version !== 1 ||
    !["create", "update"].includes(payload.operation) ||
    !payload.recipe ||
    typeof payload.recipe !== "object"
  )
    return fail(400, "Invalid recipe submission.");
  if (
    payload.operation === "update" &&
    !/^[a-f0-9]{64}$/.test(payload.base_revision || "")
  )
    return fail(400, "Reload the latest recipe before editing.");
  const id = payload.recipe.id;
  if (
    typeof id !== "string" ||
    !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) ||
    id.length > 80 ||
    data.title !== `Recipe · ${payload.operation} ${id}`
  )
    return fail(400, "Invalid recipe submission.");
  const idemKey = `idempotency:${session.userId}:${data.idempotencyKey}`;
  const prior = await env.SESSIONS.get(idemKey);
  if (prior) return json(JSON.parse(prior), 200);
  const response = await github(`/repos/${REPO}/issues`, session.token, {
    method: "POST",
    body: JSON.stringify({ title: data.title, body: data.body }),
  });
  if (!response.ok) {
    if (response.status === 401) {
      await env.SESSIONS.delete(`session:${session.id}`);
      return fail(401, "GitHub sign-in expired. Please sign in again.", {
        "set-cookie": clearCookie(),
      });
    }
    return fail(502, "GitHub could not create the issue. Please try later.");
  }
  const issue = await response.json();
  const result = { issueNumber: issue.number, issueUrl: issue.html_url };
  try {
    await env.SESSIONS.put(idemKey, JSON.stringify(result), {
      expirationTtl: SESSION_SECONDS,
    });
  } catch {
    /* return the created issue; a KV outage must not invite a duplicate retry */
  }
  return json(result, 201);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    try {
      if (request.method === "OPTIONS") {
        if (request.headers.get("origin") !== env.SITE_ORIGIN)
          return fail(403, "Origin not allowed.");
        const method =
          request.headers.get("access-control-request-method") || "";
        const headers = (
          request.headers.get("access-control-request-headers") || ""
        )
          .toLowerCase()
          .split(",")
          .map((v) => v.trim())
          .filter(Boolean);
        if (method !== "GET" && method !== "POST")
          return fail(405, "Method not allowed.");
        if (headers.some((v) => v !== "content-type" && v !== "x-csrf-token"))
          return fail(403, "Headers not allowed.");
        return cors(
          new Response(null, {
            status: 204,
            headers: {
              "access-control-allow-methods": "GET, POST, OPTIONS",
              "access-control-allow-headers": "Content-Type, X-CSRF-Token",
              "access-control-max-age": "600",
              "cache-control": "no-store",
            },
          }),
          request,
          env,
        );
      }
      if (url.pathname === "/api/auth/start" && request.method === "GET") {
        const limit = await env.AUTH_LIMITER.limit({
          key: request.headers.get("cf-connecting-ip") || "unknown",
        });
        return cors(
          limit.success
            ? await login(env)
            : fail(429, "Please wait before trying to sign in again."),
          request,
          env,
        );
      }
      if (url.pathname === "/api/auth/callback" && request.method === "GET")
        return await callback(request, env);
      if (url.pathname === "/api/session" && request.method === "GET") {
        const session = await sessionFor(request, env);
        if (!session)
          return cors(json({ authenticated: false }, 200), request, env);
        let authorized = false,
          checked = false;
        try {
          authorized = await allowlisted(env, session.userId);
          checked = true;
        } catch {
          /* fail closed, but allow the user to sign out */
        }
        if (checked && !authorized)
          await env.SESSIONS.delete(`session:${session.id}`);
        return cors(
          json(
            {
              authenticated: true,
              authorized,
              user: { id: session.userId, login: session.login },
              ...(!checked || authorized ? { csrfToken: session.csrf } : {}),
            },
            200,
            checked && !authorized ? { "set-cookie": clearCookie() } : {},
          ),
          request,
          env,
        );
      }
      if (url.pathname === "/api/logout" && request.method === "POST") {
        if (!sameOrigin(request, env))
          return cors(
            fail(403, "Request could not be verified."),
            request,
            env,
          );
        const session = await sessionFor(request, env);
        if (!session)
          return cors(
            json({ ok: true }, 200, { "set-cookie": clearCookie() }),
            request,
            env,
          );
        if (
          !sameOrigin(request, env) ||
          request.headers.get("x-csrf-token") !== session.csrf
        )
          return cors(
            fail(403, "Request could not be verified."),
            request,
            env,
          );
        await env.SESSIONS.delete(`session:${session.id}`);
        return cors(
          json({ ok: true }, 200, { "set-cookie": clearCookie() }),
          request,
          env,
        );
      }
      if (url.pathname === "/api/issues" && request.method === "POST") {
        const auth = await authenticated(request, env, true);
        if (auth.error) return cors(auth.error, request, env);
        const limit = await env.SUBMIT_LIMITER.limit({
          key: `${auth.session.userId}:${request.headers.get("cf-connecting-ip") || "unknown"}`,
        });
        if (!limit.success)
          return cors(
            fail(429, "Please wait before submitting another recipe."),
            request,
            env,
          );
        return cors(
          await createIssue(request, env, auth.session),
          request,
          env,
        );
      }
      return cors(fail(404, "Not found."), request, env);
    } catch {
      const response = fail(
        503,
        "Submission service is temporarily unavailable.",
      );
      return url.pathname === "/api/auth/callback"
        ? callbackResponse(response)
        : cors(response, request, env);
    }
  },
};
