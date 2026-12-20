import assert from "node:assert/strict";
import http from "node:http";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import test from "node:test";

// R8 review: FastAPI now gzips large answers (GZipMiddleware). The Next proxy
// must hand the browser the decoded bytes without a stale Content-Encoding or
// Content-Length, so JSON and report downloads (CSV/XLSX) stay intact.

const { fetchBackend } = await import("../../src/app/lib/backend-proxy.ts");
const root = fileURLToPath(new URL("../..", import.meta.url));

async function startGzipBackend(payload, headers) {
  const requests = [];
  const server = http.createServer((req, res) => {
    requests.push({ acceptEncoding: req.headers["accept-encoding"] ?? "" });
    const gzip = /\bgzip\b/.test(req.headers["accept-encoding"] ?? "");
    const body = gzip ? gzipSync(payload) : payload;
    res.writeHead(200, { ...headers, ...(gzip ? { "content-encoding": "gzip" } : {}), "content-length": body.length });
    res.end(body);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    origin: `http://127.0.0.1:${server.address().port}`,
    requests,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

test("a gzipped JSON answer reaches the proxy decoded", async () => {
  const data = { products: Array.from({ length: 200 }, (_, index) => ({ sku: `SKU-${index}`, stocks: [] })) };
  const backend = await startGzipBackend(Buffer.from(JSON.stringify(data)), { "content-type": "application/json" });
  try {
    const response = await fetchBackend({
      method: "GET",
      url: `${backend.origin}/inventory/stock/matrix`,
      headers: new Headers({ authorization: "Bearer t" }),
    });
    assert.equal(response.status, 200);
    assert.match(backend.requests[0].acceptEncoding, /gzip/, "Node's fetch asks for gzip by itself");
    assert.deepEqual(await response.json(), data);
  } finally {
    await backend.close();
  }
});

test("a gzipped report download keeps its bytes and its filename header", async () => {
  const csv = Buffer.from("tanggal,omzet\n2026-12-18,18420000\n".repeat(50));
  const backend = await startGzipBackend(csv, {
    "content-type": "text/csv; charset=utf-8",
    "content-disposition": 'attachment; filename="laporan.csv"',
    "x-row-count": "50",
  });
  try {
    const response = await fetchBackend({
      method: "POST",
      url: `${backend.origin}/reporting/export`,
      headers: new Headers({ "content-type": "application/json" }),
      body: new TextEncoder().encode("{}").buffer,
    });
    assert.equal(response.headers.get("content-disposition"), 'attachment; filename="laporan.csv"');
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), csv);
  } finally {
    await backend.close();
  }
});

test("the proxy never forwards Content-Encoding or Content-Length of the decoded body", () => {
  const route = readFileSync(join(root, "app/api/backend/[...path]/route.ts"), "utf8");
  const allowlist = route.match(/FORWARD_RESPONSE_HEADERS = new Set\(\[([\s\S]*?)\]\)/)?.[1] ?? "";
  assert.match(allowlist, /"content-disposition"/);
  assert.doesNotMatch(allowlist, /"content-encoding"/);
  assert.doesNotMatch(allowlist, /"content-length"/);
});
