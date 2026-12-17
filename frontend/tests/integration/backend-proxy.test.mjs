import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import http from "node:http";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = fileURLToPath(new URL("../..", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");
const { fetchBackend } = await import("../../src/app/lib/backend-proxy.ts");

/**
 * Backend tiruan yang berperilaku seperti FastAPI: route didaftarkan dengan
 * garis miring di akhir (`/transactions/`), dan path tanpa garis miring dijawab
 * 307 dengan `Location` absolut. `redirectHost` meniru host/scheme di `Location`
 * yang bisa berbeda dari BACKEND_URL (mis. di belakang reverse proxy).
 */
async function startFakeBackend({ redirectHost } = {}) {
  const received = [];
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      received.push({ method: req.method, url: req.url, authorization: req.headers.authorization, body });
      const { pathname, search } = new URL(req.url, "http://backend");
      if (pathname === "/transactions" || pathname === "/stores") {
        const host = redirectHost ?? `http://127.0.0.1:${server.address().port}`;
        res.writeHead(307, { location: `${host}${pathname}/${search}` });
        res.end();
        return;
      }
      if (pathname === "/old-path") {
        res.writeHead(307, { location: `http://127.0.0.1:${server.address().port}/new-path` });
        res.end();
        return;
      }
      const status = req.method === "POST" ? 201 : 200;
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify({ method: req.method, url: req.url, body }));
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  return { baseUrl, received, close: () => new Promise((resolve) => server.close(resolve)) };
}

const jsonBody = (value) => new TextEncoder().encode(JSON.stringify(value)).buffer;
const authHeaders = () => new Headers({ "content-type": "application/json", authorization: "Bearer token-kasir" });

test("POST to a slash route is replayed with its body after the backend's 307 (POS checkout)", async () => {
  const backend = await startFakeBackend();
  try {
    const payload = { store_nbr: 1, items: [{ product_id: "p-1", quantity: 2 }] };

    const response = await fetchBackend(`${backend.baseUrl}/transactions`, {
      method: "POST",
      headers: authHeaders(),
      body: jsonBody(payload),
    });

    assert.equal(response.status, 201);
    const echoed = await response.json();
    assert.equal(echoed.url, "/transactions/");
    assert.deepEqual(JSON.parse(echoed.body), payload);
    const final = backend.received.at(-1);
    assert.equal(final.method, "POST");
    assert.equal(final.authorization, "Bearer token-kasir");
  } finally {
    await backend.close();
  }
});

test("slash redirect is followed to BACKEND_URL, not to the host in Location", async () => {
  const backend = await startFakeBackend({ redirectHost: "http://backend.internal.invalid:1" });
  try {
    const response = await fetchBackend(`${backend.baseUrl}/transactions?debug=1`, {
      method: "POST",
      headers: authHeaders(),
      body: jsonBody({ store_nbr: 1 }),
    });

    assert.equal(response.status, 201);
    assert.equal((await response.json()).url, "/transactions/?debug=1");
  } finally {
    await backend.close();
  }
});

test("GET to a slash route still works", async () => {
  const backend = await startFakeBackend();
  try {
    const response = await fetchBackend(`${backend.baseUrl}/stores`, { method: "GET", headers: authHeaders() });

    assert.equal(response.status, 200);
    assert.equal((await response.json()).url, "/stores/");
  } finally {
    await backend.close();
  }
});

/**
 * Meniru `fetch` Next.js di route handler (dedupe-fetch): respons GET di-`tee()`,
 * satu cabang dikembalikan dan cabang lain disimpan tanpa pernah dibaca.
 */
const nextLikeDedupeFetch = (realFetch) => async (input, init) => {
  const response = await realFetch(input, init);
  if ((init?.method ?? "GET") !== "GET" || !response.body) return response;
  const [returned, heldByCache] = response.body.tee();
  nextLikeDedupeFetch.held.push(heldByCache);
  return new Response(returned, { status: response.status, statusText: response.statusText, headers: response.headers });
};
nextLikeDedupeFetch.held = [];

const withinMs = (promise, ms) =>
  Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error(`no response within ${ms} ms`)), ms).unref()),
  ]);

test("GET slash redirect does not hang when Next.js clones GET responses", async () => {
  const backend = await startFakeBackend();
  const realFetch = globalThis.fetch;
  globalThis.fetch = nextLikeDedupeFetch(realFetch);
  try {
    const response = await withinMs(
      fetchBackend(`${backend.baseUrl}/stores?limit=5`, { method: "GET", headers: authHeaders() }),
      3_000,
    );

    assert.equal(response.status, 200);
    assert.equal((await response.json()).url, "/stores/?limit=5");
  } finally {
    globalThis.fetch = realFetch;
    await backend.close();
  }
});

test("a redirect to another path is returned as is, not followed", async () => {
  const backend = await startFakeBackend();
  try {
    const response = await fetchBackend(`${backend.baseUrl}/old-path`, {
      method: "POST",
      headers: authHeaders(),
      body: jsonBody({}),
    });

    assert.equal(response.status, 307);
    assert.deepEqual(
      backend.received.map((r) => r.url),
      ["/old-path"],
    );
  } finally {
    await backend.close();
  }
});

test("the /api/backend proxy route forwards through fetchBackend", () => {
  const route = read("app/api/backend/[...path]/route.ts");

  assert.match(route, /fetchBackend\(/);
  assert.doesNotMatch(route, /await fetch\(/);
});
