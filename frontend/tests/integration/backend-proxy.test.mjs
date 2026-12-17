import assert from "node:assert/strict";
import http from "node:http";
import test from "node:test";

const { fetchBackend } = await import("../../src/app/lib/backend-proxy.ts");

/**
 * Minimal stand-in for FastAPI with `redirect_slashes=True`: unknown paths whose
 * slash-toggled twin is a route get a 307 to that twin, built from `locationOrigin`
 * (defaults to the Host header, like Starlette does).
 */
async function startBackend({ routes, redirects = {}, locationOrigin } = {}) {
  const requests = [];
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      const body = Buffer.concat(chunks).toString("utf8");
      const { pathname, search } = new URL(req.url, "http://placeholder");
      requests.push({
        method: req.method,
        path: pathname,
        search,
        body,
        authorization: req.headers.authorization,
        contentType: req.headers["content-type"],
      });

      if (routes.has(pathname)) {
        res.writeHead(201, { "content-type": "application/json" });
        res.end(JSON.stringify({ path: pathname, search, body }));
        return;
      }
      const origin = locationOrigin ?? `http://${req.headers.host}`;
      if (redirects[pathname]) {
        res.writeHead(307, { location: `${origin}${redirects[pathname]}` });
        res.end();
        return;
      }
      const twin = pathname.endsWith("/") ? pathname.slice(0, -1) : `${pathname}/`;
      if (routes.has(twin)) {
        res.writeHead(307, { location: `${origin}${twin}${search}` });
        res.end();
        return;
      }
      res.writeHead(404, { "content-type": "application/json" });
      res.end(JSON.stringify({ detail: "Not Found" }));
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    origin: `http://127.0.0.1:${server.address().port}`,
    requests,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

const checkoutPayload = JSON.stringify({
  store_nbr: 1,
  cashier_id: 7,
  client_txn_id: "pos-1-abc",
  items: [{ product_id: "p-1", quantity: 2, unit_price_at_time: 3500, version_at_transaction: 4 }],
});

const jsonHeaders = () =>
  new Headers({ "content-type": "application/json", authorization: "Bearer cashier-token" });

const bodyOf = (text) => new TextEncoder().encode(text).buffer;

test("POST to a slash route resends the body after FastAPI's 307 (single POS checkout)", async () => {
  const backend = await startBackend({ routes: new Set(["/transactions/"]) });
  try {
    const response = await fetchBackend({
      method: "POST",
      url: `${backend.origin}/transactions`,
      headers: jsonHeaders(),
      body: bodyOf(checkoutPayload),
    });

    assert.equal(response.status, 201);
    assert.deepEqual(await response.json(), { path: "/transactions/", search: "", body: checkoutPayload });
    const final = backend.requests.at(-1);
    assert.equal(final.method, "POST");
    assert.equal(final.authorization, "Bearer cashier-token");
    assert.equal(final.contentType, "application/json");
  } finally {
    await backend.close();
  }
});

test("PATCH to a no-slash route resends the body when the client added a slash", async () => {
  const backend = await startBackend({ routes: new Set(["/inventory/products/p-1"]) });
  try {
    const response = await fetchBackend({
      method: "PATCH",
      url: `${backend.origin}/inventory/products/p-1/?store_nbr=1`,
      headers: jsonHeaders(),
      body: bodyOf('{"price":4000}'),
    });

    assert.equal(response.status, 201);
    assert.deepEqual(await response.json(), {
      path: "/inventory/products/p-1",
      search: "?store_nbr=1",
      body: '{"price":4000}',
    });
  } finally {
    await backend.close();
  }
});

test("slash redirect is resent to the configured backend, never to the Location origin", async () => {
  const stranger = await startBackend({ routes: new Set(["/transactions/"]) });
  const backend = await startBackend({ routes: new Set(["/transactions/"]), locationOrigin: stranger.origin });
  try {
    const response = await fetchBackend({
      method: "POST",
      url: `${backend.origin}/transactions`,
      headers: jsonHeaders(),
      body: bodyOf(checkoutPayload),
    });

    assert.equal(response.status, 201);
    assert.equal(stranger.requests.length, 0);
    assert.equal(backend.requests.at(-1).path, "/transactions/");
    assert.equal(backend.requests.at(-1).authorization, "Bearer cashier-token");
  } finally {
    await backend.close();
    await stranger.close();
  }
});

test("redirects other than a trailing-slash toggle are returned, not followed", async () => {
  const backend = await startBackend({ routes: new Set(["/elsewhere"]), redirects: { "/transactions": "/elsewhere" } });
  try {
    const response = await fetchBackend({
      method: "POST",
      url: `${backend.origin}/transactions`,
      headers: jsonHeaders(),
      body: bodyOf(checkoutPayload),
    });

    assert.equal(response.status, 307);
    assert.equal(backend.requests.length, 1);
  } finally {
    await backend.close();
  }
});

test("slash redirect does not stall when fetch returns a tee'd body like Next's patched fetch", async () => {
  const backend = await startBackend({ routes: new Set(["/transactions/"]) });
  const realFetch = globalThis.fetch;
  const unreadBranches = [];
  globalThis.fetch = async (...args) => {
    const response = await realFetch(...args);
    if (!response.body) return response;
    const [returned, kept] = response.body.tee();
    unreadBranches.push(kept);
    return new Response(returned, { status: response.status, statusText: response.statusText, headers: response.headers });
  };
  try {
    const stalled = new Promise((_, reject) => {
      setTimeout(() => reject(new Error("fetchBackend stalled on the redirect response")), 2000).unref();
    });
    const response = await Promise.race([
      fetchBackend({ method: "GET", url: `${backend.origin}/transactions?limit=5`, headers: jsonHeaders() }),
      stalled,
    ]);

    assert.equal(response.status, 201);
    assert.equal(backend.requests.at(-1).path, "/transactions/");
  } finally {
    globalThis.fetch = realFetch;
    await backend.close();
  }
});

test("GET without a body is forwarded unchanged", async () => {
  const backend = await startBackend({ routes: new Set(["/stores/"]) });
  try {
    const response = await fetchBackend({
      method: "GET",
      url: `${backend.origin}/stores/?limit=5`,
      headers: jsonHeaders(),
    });

    assert.equal(response.status, 201);
    assert.equal(backend.requests.length, 1);
    assert.equal(backend.requests[0].search, "?limit=5");
  } finally {
    await backend.close();
  }
});
