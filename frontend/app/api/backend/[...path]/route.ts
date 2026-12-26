/**
 * Catch-all Backend Proxy — /api/backend/[...path]/route.ts
 *
 * Forward SEMUA request FE ke backend FastAPI dengan inject Bearer token
 * dari httpOnly cookie. Ini jembatan yang membuat ADR-002 (cookie auth)
 * compatible dengan backend yang Bearer-only.
 *
 * Mapping:
 *   FE: api("/inventory/products")
 *   → fetch("/api/backend/inventory/products")
 *   → Next baca cookie ss_access_token
 *   → fetch("{BACKEND_URL}/inventory/products", { Authorization: Bearer ... })
 *   → return streamed response
 *
 * Support semua HTTP method (GET, POST, PUT, PATCH, DELETE).
 * Body passthrough, headers allowlist, response streamed.
 * Header ke backend dibangun `forwardRequestHeaders` (src/app/lib/backend-proxy.ts):
 * allowlist + IP browser dan rahasia proxy (X-Ritma-Client-IP, X-Ritma-Proxy-Secret)
 * + Bearer dari cookie. X-Forwarded-For dari browser tidak diteruskan.
 * Redirect trailing-slash FastAPI (307) ditangani di `fetchBackend`
 * (lihat `src/app/lib/backend-proxy.ts`), bukan oleh auto-follow `fetch`.
 *
 * Catatan:
 *   - Auth endpoints (/auth/login, /auth/me, dll) DIBLOK di sini —
 *     wajib pakai route khusus `/api/auth/*` yang handle Set-Cookie.
 *     Ini defensive: cegah token accidentally bocor via generic response.
 */

import { NextRequest, NextResponse } from "next/server";
import { getAuthCookie, getBackendUrl } from "@/app/lib/auth-cookie";
import { fetchBackend, forwardRequestHeaders, resolveProxyPath } from "@/app/lib/backend-proxy";

// Headers dari response backend yang kita forward ke client.
const FORWARD_RESPONSE_HEADERS = new Set([
  "content-type",
  "content-disposition", // untuk file download (reporting export)
  "x-row-count",         // custom header dari reporting
  "cache-control",
]);

async function handle(request: NextRequest, method: string) {
  // Extract path segments: /api/backend/inventory/products → "inventory/products".
  // Didekode dan dinormalkan sebelum dicek (backend mendekode %2F); path auth yang
  // hanya boleh lewat /api/auth/* ditolak (lihat resolveProxyPath).
  const url = new URL(request.url);
  const resolved = resolveProxyPath(url.pathname.replace(/^\/api\/backend\/?/, ""));
  if ("error" in resolved) {
    return NextResponse.json(
      {
        detail:
          resolved.error === "blocked"
            ? "Path ini harus diakses via /api/auth/* route khusus"
            : "Path tidak valid",
      },
      { status: 400 }
    );
  }
  const pathSegments = resolved.path;

  const token = await getAuthCookie();
  if (!token) {
    return NextResponse.json(
      { detail: "Not authenticated" },
      { status: 401 }
    );
  }

  // Build backend URL dengan preserve query string.
  const backendUrl = `${getBackendUrl()}/${pathSegments}${url.search}`;

  // Allowlist + identitas klien (IP browser, rahasia proxy) + Authorization.
  const forwardHeaders = forwardRequestHeaders(request.headers, token);

  // Passthrough body untuk non-GET methods.
  let body: ArrayBuffer | undefined;
  if (method !== "GET" && method !== "HEAD" && method !== "DELETE") {
    body = await request.arrayBuffer();
  }

  let backendResponse: Response;
  try {
    backendResponse = await fetchBackend({
      method,
      url: backendUrl,
      headers: forwardHeaders,
      body,
    });
  } catch (err) {
    console.error(`[proxy ${method} /${pathSegments}] Backend unreachable:`, err);
    return NextResponse.json(
      { detail: "Tidak dapat menghubungi server" },
      { status: 503 }
    );
  }

  // Halaman backend tidak boleh berjalan di alamat aplikasi, tempat cookie sesinya berlaku.
  if (backendResponse.headers.get("content-type")?.startsWith("text/html")) {
    return NextResponse.json({ detail: "Not Found" }, { status: 404 });
  }

  // Stream response body apa adanya (support download, JSON, text).
  const responseHeaders = new Headers();
  for (const [name, value] of backendResponse.headers.entries()) {
    if (FORWARD_RESPONSE_HEADERS.has(name.toLowerCase())) {
      responseHeaders.set(name, value);
    }
  }

  return new NextResponse(backendResponse.body, {
    status: backendResponse.status,
    statusText: backendResponse.statusText,
    headers: responseHeaders,
  });
}

export async function GET(req: NextRequest) { return handle(req, "GET"); }
export async function POST(req: NextRequest) { return handle(req, "POST"); }
export async function PUT(req: NextRequest) { return handle(req, "PUT"); }
export async function PATCH(req: NextRequest) { return handle(req, "PATCH"); }
export async function DELETE(req: NextRequest) { return handle(req, "DELETE"); }
