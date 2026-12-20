import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import http from "node:http";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

// Bug "Batas percobaan login dan IP di riwayat masuk" (SPEC bagian 3).
// Backend hanya melihat server Next sebagai pengirim. Route handler Next
// memberi tahu IP browser lewat `X-Ritma-Client-IP` dan membuktikan dirinya
// dengan `X-Ritma-Proxy-Secret` (env server `PROXY_SHARED_SECRET`). Header
// `x-forwarded-for` milik permintaan tidak pernah diteruskan ke backend.

const root = fileURLToPath(new URL("../..", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");
const posix = (path) => path.split(sep).join("/");

const proxy = await import("../../src/app/lib/backend-proxy.ts");
const { CLIENT_IP_HEADER, PROXY_SECRET_HEADER, browserIp, clientIdentityHeaders, forwardRequestHeaders, fetchBackend } =
  proxy;

const SECRET = "test-proxy-secret-0123456789abcdef";

const lower = (record) => Object.fromEntries(Object.entries(record).map(([k, v]) => [k.toLowerCase(), v]));

/* ------------------------------------------------------------------ */
/* Sumber IP browser                                                    */
/* ------------------------------------------------------------------ */

test("header names match the backend (core/client_ip.py)", () => {
  assert.equal(CLIENT_IP_HEADER, "X-Ritma-Client-IP");
  assert.equal(PROXY_SECRET_HEADER, "X-Ritma-Proxy-Secret");
  const backend = readFileSync(join(root, "..", "backend", "core", "client_ip.py"), "utf8");
  assert.match(backend, /CLIENT_IP_HEADER = "X-Ritma-Client-IP"/);
  assert.match(backend, /PROXY_SECRET_HEADER = "X-Ritma-Proxy-Secret"/);
});

test("browser IP comes from x-real-ip first, then the first x-forwarded-for entry", () => {
  assert.equal(browserIp(new Headers({ "x-real-ip": " 203.0.113.7 ", "x-forwarded-for": "198.51.100.1" })), "203.0.113.7");
  assert.equal(browserIp(new Headers({ "x-forwarded-for": " 203.0.113.8 , 10.0.0.1, 10.0.0.2" })), "203.0.113.8");
  assert.equal(browserIp(new Headers({ "x-forwarded-for": "2001:db8::1" })), "2001:db8::1");
  assert.equal(browserIp(new Headers({ "x-real-ip": "  ", "x-forwarded-for": "203.0.113.9" })), "203.0.113.9");
  assert.equal(browserIp(new Headers({ "x-forwarded-for": " , 10.0.0.1" })), null);
  assert.equal(browserIp(new Headers()), null);
});

/* ------------------------------------------------------------------ */
/* Header identitas ke backend                                          */
/* ------------------------------------------------------------------ */

test("identity headers carry the browser IP and the secret from the server env", () => {
  const incoming = new Headers({
    "x-real-ip": "203.0.113.7",
    "x-forwarded-for": "198.51.100.66, 10.0.0.1",
    "user-agent": "Mozilla/5.0 test",
  });

  const headers = lower(clientIdentityHeaders(incoming, SECRET));

  assert.deepEqual(headers, {
    "x-ritma-client-ip": "203.0.113.7",
    "x-ritma-proxy-secret": SECRET,
    "user-agent": "Mozilla/5.0 test",
  });
});

test("the secret defaults to process.env.PROXY_SHARED_SECRET and is omitted when unset", () => {
  const incoming = new Headers({ "x-forwarded-for": "203.0.113.7" });
  const saved = process.env.PROXY_SHARED_SECRET;
  try {
    process.env.PROXY_SHARED_SECRET = SECRET;
    assert.equal(lower(clientIdentityHeaders(incoming))["x-ritma-proxy-secret"], SECRET);

    delete process.env.PROXY_SHARED_SECRET;
    const unset = lower(clientIdentityHeaders(incoming));
    assert.equal("x-ritma-proxy-secret" in unset, false);
    assert.equal(unset["x-ritma-client-ip"], "203.0.113.7");

    process.env.PROXY_SHARED_SECRET = "";
    assert.equal("x-ritma-proxy-secret" in lower(clientIdentityHeaders(incoming)), false);
  } finally {
    if (saved === undefined) delete process.env.PROXY_SHARED_SECRET;
    else process.env.PROXY_SHARED_SECRET = saved;
  }
});

test("identity headers never forward the raw x-forwarded-for or x-real-ip", () => {
  const incoming = new Headers({ "x-forwarded-for": "198.51.100.66", "x-real-ip": "198.51.100.67" });

  const headers = lower(clientIdentityHeaders(incoming, SECRET));

  assert.equal("x-forwarded-for" in headers, false);
  assert.equal("x-real-ip" in headers, false);
  assert.equal("forwarded" in headers, false);
});

test("generic proxy headers: allowlist + identity + our Bearer token, nothing else from the browser", () => {
  const incoming = new Headers({
    "content-type": "application/json",
    accept: "application/json",
    "accept-language": "id",
    "user-agent": "Mozilla/5.0 test",
    "x-forwarded-for": "198.51.100.66, 10.0.0.1",
    "x-real-ip": "203.0.113.7",
    forwarded: "for=198.51.100.68",
    cookie: "ss_access_token=browser-cookie",
    authorization: "Bearer from-the-browser",
    host: "app.example.com",
    [PROXY_SECRET_HEADER]: "forged-by-the-browser",
    [CLIENT_IP_HEADER]: "198.51.100.69",
  });

  const headers = forwardRequestHeaders(incoming, "cookie-token", SECRET);

  assert.deepEqual(Object.fromEntries(headers.entries()), {
    accept: "application/json",
    "accept-language": "id",
    authorization: "Bearer cookie-token",
    "content-type": "application/json",
    "user-agent": "Mozilla/5.0 test",
    "x-ritma-client-ip": "203.0.113.7",
    "x-ritma-proxy-secret": SECRET,
  });
});

test("without a secret the browser's own X-Ritma headers are still dropped", () => {
  const incoming = new Headers({
    [PROXY_SECRET_HEADER]: "forged-by-the-browser",
    [CLIENT_IP_HEADER]: "198.51.100.69",
  });

  const headers = forwardRequestHeaders(incoming, "cookie-token", "");

  assert.equal(headers.get(PROXY_SECRET_HEADER), null);
  assert.equal(headers.get(CLIENT_IP_HEADER), null);
});

test("the backend receives the identity headers and no x-forwarded-for over the wire", async () => {
  const seen = [];
  const server = http.createServer((req, res) => {
    seen.push(req.headers);
    res.writeHead(200, { "content-type": "application/json" });
    res.end("{}");
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const incoming = new Headers({ "x-forwarded-for": "203.0.113.7, 198.51.100.66", "user-agent": "Mozilla/5.0 test" });
    const response = await fetchBackend({
      method: "GET",
      url: `http://127.0.0.1:${server.address().port}/inventory/products`,
      headers: forwardRequestHeaders(incoming, "cookie-token", SECRET),
    });

    assert.equal(response.status, 200);
    const received = seen.at(-1);
    assert.equal(received["x-ritma-client-ip"], "203.0.113.7");
    assert.equal(received["x-ritma-proxy-secret"], SECRET);
    assert.equal(received["x-forwarded-for"], undefined);
    assert.equal(received["x-real-ip"], undefined);
    assert.equal(received.authorization, "Bearer cookie-token");
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

/* ------------------------------------------------------------------ */
/* Semua route handler yang memanggil backend memakai helper yang sama  */
/* ------------------------------------------------------------------ */

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

const routeFiles = walk(join(root, "app", "api")).filter((path) => path.endsWith("route.ts"));

/** Source without comments, so doc comments may mention fetch() or x-forwarded-for. */
const code = (path) =>
  readFileSync(path, "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");

test("every Next route handler calls the backend through the shared helpers, never bare fetch", () => {
  const callers = routeFiles.filter((path) => /getBackendUrl\(\)/.test(readFileSync(path, "utf8")));
  assert.ok(callers.length >= 18, `expected the auth and backend proxies, found ${callers.length}`);

  for (const path of callers) {
    const source = code(path);
    const name = posix(relative(root, path));
    assert.match(source, /\bbackendFetch\(|\bfetchBackend\(/, `${name} uses getBackendUrl() but no backend helper`);
    assert.doesNotMatch(source, /(?<![\w.])fetch\(/, `${name}: use backendFetch() (identity headers, redirect: "manual")`);
    assert.doesNotMatch(source, /backendHeaders\(/, `${name}: backendFetch() already adds the identity headers`);
    assert.doesNotMatch(source, /x-forwarded-for|x-real-ip/i, `${name} must not forward x-forwarded-for or x-real-ip`);
  }
  const generic = code(join(root, "app", "api", "backend", "[...path]", "route.ts"));
  assert.match(generic, /forwardRequestHeaders\(/);
});

test("the sign-in profile fetch also goes through backendFetch", () => {
  const source = code(join(root, "src", "app", "lib", "auth-session.ts"));
  assert.match(source, /backendFetch\(/);
  assert.doesNotMatch(source, /(?<![\w.])fetch\(/);
});

test("backendFetch() adds the identity headers and never follows a redirect itself", () => {
  const source = read("src/app/lib/auth-cookie.ts");
  assert.match(source, /export async function backendFetch\(/);
  assert.match(source, /fetchBackend\(\{/);
  assert.match(source, /headers: new Headers\(await backendHeaders\(/);
  assert.match(read("src/app/lib/backend-proxy.ts"), /redirect: "manual"/);
});

test("backendHeaders() reads the incoming request headers on the server", () => {
  const source = read("src/app/lib/auth-cookie.ts");
  assert.match(source, /import \{[^}]*\bheaders\b[^}]*\} from "next\/headers"/);
  assert.match(source, /export async function backendHeaders\(/);
  assert.match(source, /clientIdentityHeaders\(await headers\(\)\)/);
});

/* ------------------------------------------------------------------ */
/* Rahasia hanya di server                                              */
/* ------------------------------------------------------------------ */

const sourceFiles = [
  ...walk(join(root, "app")),
  ...walk(join(root, "src")),
  ...walk(join(root, "components")),
  join(root, "middleware.ts"),
  join(root, "next.config.mjs"),
].filter((path) => /\.(ts|tsx|js|jsx|mjs)$/.test(path));

test("the proxy secret is never a NEXT_PUBLIC_ variable or in next.config env", () => {
  for (const path of [...sourceFiles, join(root, ".env.local.example"), join(root, "..", ".env.example")]) {
    assert.doesNotMatch(readFileSync(path, "utf8"), /NEXT_PUBLIC_[A-Z_]*SECRET/, posix(relative(root, path)));
  }
  assert.doesNotMatch(read("next.config.mjs"), /PROXY_SHARED_SECRET/);
});

test("only the server proxy helper reads PROXY_SHARED_SECRET", () => {
  const readers = sourceFiles
    .filter((path) => readFileSync(path, "utf8").includes("PROXY_SHARED_SECRET"))
    .map((path) => posix(relative(root, path)));
  assert.deepEqual(readers, ["src/app/lib/backend-proxy.ts"]);
});

test("the proxy helpers are imported only by server code, never by a client component", () => {
  const serverHelpers = ["@/app/lib/backend-proxy", "@/app/lib/auth-cookie", "@/app/lib/auth-session"];
  const allowed = new Set(["src/app/lib/auth-cookie.ts", "src/app/lib/auth-session.ts"]);

  for (const path of sourceFiles) {
    const source = readFileSync(path, "utf8");
    const name = posix(relative(root, path));
    const imports = serverHelpers.filter((helper) => source.includes(`"${helper}"`));
    if (imports.length === 0) continue;
    assert.ok(
      name.startsWith("app/api/") || allowed.has(name),
      `${name} imports ${imports.join(", ")}; only Next route handlers may`
    );
    assert.doesNotMatch(source, /^\s*["']use client["']/m, `${name} is a client component`);
  }
});

test("a missing secret in production is logged once, without values", () => {
  const savedSecret = process.env.PROXY_SHARED_SECRET;
  const savedEnv = process.env.NODE_ENV;
  const realError = console.error;
  const logged = [];
  console.error = (...args) => logged.push(args.join(" "));
  try {
    delete process.env.PROXY_SHARED_SECRET;
    process.env.NODE_ENV = "production";
    const incoming = new Headers({ "x-real-ip": "203.0.113.7" });
    clientIdentityHeaders(incoming);
    clientIdentityHeaders(incoming);
    forwardRequestHeaders(incoming, "cookie-token");
  } finally {
    console.error = realError;
    if (savedSecret === undefined) delete process.env.PROXY_SHARED_SECRET;
    else process.env.PROXY_SHARED_SECRET = savedSecret;
    if (savedEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = savedEnv;
  }
  assert.equal(logged.length, 1, logged.join("\n"));
  assert.match(logged[0], /PROXY_SHARED_SECRET/);
  assert.doesNotMatch(logged[0], /203\.0\.113\.7|cookie-token/);
});

test("the server env example documents PROXY_SHARED_SECRET without NEXT_PUBLIC_", () => {
  assert.match(read(".env.local.example"), /^PROXY_SHARED_SECRET=$/m);
  assert.match(readFileSync(join(root, "..", ".env.example"), "utf8"), /^PROXY_SHARED_SECRET=$/m);
});
