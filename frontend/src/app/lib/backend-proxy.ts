/**
 * Forward satu request dari proxy `/api/backend/*` ke backend FastAPI.
 * Dipakai oleh `app/api/backend/[...path]/route.ts`.
 *
 * Kenapa redirect tidak diikuti otomatis oleh `fetch`:
 * - Next 308-redirect `/api/backend/transactions/` → `/api/backend/transactions`
 *   (trailing slash dibuang), lalu FastAPI `redirect_slashes` menjawab
 *   `307 → /transactions/`. Undici gagal mengirim ulang body ArrayBuffer/Uint8Array/
 *   Buffer saat mengikuti redirect ("detached ArrayBuffer") → proxy jawab 503.
 * - `Location` dari FastAPI dibangun dari Host/scheme yang dilihat uvicorn. Di balik
 *   reverse proxy TLS itu bisa `http://` atau host lain; `fetch` lalu membuang header
 *   `Authorization` karena beda origin.
 *
 * Jadi: `redirect: "manual"`, dan khusus 307/308 yang hanya menambah/membuang trailing
 * slash, request dikirim ulang SEKALI ke origin backend yang dikonfigurasi (bukan ke
 * origin di `Location`), dengan method, header, dan body yang sama. Redirect lain
 * dikembalikan apa adanya.
 *
 * Identitas klien (dipakai semua route handler yang memanggil backend):
 * backend hanya melihat server Next sebagai pengirim, jadi IP browser dikirim di
 * `X-Ritma-Client-IP`, dibuktikan dengan rahasia bersama di `X-Ritma-Proxy-Secret`
 * (env server `PROXY_SHARED_SECRET`, tanpa awalan NEXT_PUBLIC_, tidak pernah sampai ke
 * browser). Backend memakainya untuk batas percobaan login dan riwayat masuk
 * (`backend/core/client_ip.py`). `x-forwarded-for`/`x-real-ip` milik permintaan tidak
 * pernah diteruskan.
 *
 * Modul ini sengaja tanpa import supaya bisa dites langsung dengan node:test.
 */

export const CLIENT_IP_HEADER = "X-Ritma-Client-IP";
export const PROXY_SECRET_HEADER = "X-Ritma-Proxy-Secret";

/** Cukup `get()`: dipenuhi `Headers`, `NextRequest.headers`, dan `headers()` dari next/headers. */
type IncomingHeaders = Pick<Headers, "get">;

/**
 * IP browser seperti yang dilaporkan platform hosting ke Next: `x-real-ip`, atau
 * entri pertama `x-forwarded-for`. Di Vercel dan platform sejenis kedua header itu
 * ditimpa platform, jadi tidak bisa dipalsukan browser. Kalau Next dijalankan sendiri
 * tanpa reverse proxy yang menimpanya, nilainya bisa diisi siapa saja (lihat SPEC).
 */
export function browserIp(incoming: IncomingHeaders): string | null {
  const realIp = incoming.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  const first = incoming.get("x-forwarded-for")?.split(",")[0]?.trim();
  return first || null;
}

/**
 * Header identitas untuk setiap panggilan server Next → backend: IP browser, rahasia
 * proxy (kalau diatur), dan User-Agent browser (untuk riwayat masuk).
 */
export function clientIdentityHeaders(
  incoming: IncomingHeaders,
  secret: string | undefined = process.env.PROXY_SHARED_SECRET,
): Record<string, string> {
  const headers: Record<string, string> = {};
  const ip = browserIp(incoming);
  if (ip) headers[CLIENT_IP_HEADER] = ip;
  if (secret) headers[PROXY_SECRET_HEADER] = secret;
  else reportMissingSecret();
  const userAgent = incoming.get("user-agent");
  if (userAgent) headers["User-Agent"] = userAgent;
  return headers;
}

let missingSecretReported = false;

/** Sekali per proses: di production tanpa rahasia, semua pengguna berbagi satu batas login per IP. */
function reportMissingSecret(): void {
  if (missingSecretReported || process.env.NODE_ENV !== "production") return;
  missingSecretReported = true;
  console.error(
    "[backend-proxy] PROXY_SHARED_SECRET is not set: the backend cannot trust the browser IP, " +
      "so every user shares one per-IP sign-in limit. Set the same value on the Next server and the backend.",
  );
}

// Path yang DILARANG lewat proxy generik: harus lewat route khusus `/api/auth/*`
// (cookie httpOnly diatur di sana). Dibandingkan setelah didekode, tanpa beda huruf.
const BLOCKED_PATHS = ["auth/login", "auth/login/verify-2fa", "auth/logout", "auth/refresh", "auth/me"];

export type ProxyPath = { path: string } | { error: "invalid" | "blocked" };

/**
 * Path untuk proxy generik, dari bagian pathname setelah `/api/backend/` (masih ter-encode).
 *
 * Backend mendekode `%2F` menjadi `/`, jadi pengecekan path terlarang harus memakai
 * path yang sudah didekode, dan path yang diteruskan harus sama dengan yang dicek:
 * - `{ error: "invalid" }` (400): slash atau backslash ter-encode, backslash, segmen
 *   `.`/`..`, segmen kosong di tengah, atau percent-encoding rusak.
 * - `{ error: "blocked" }` (400): path auth yang hanya boleh lewat `/api/auth/*`.
 * - `{ path }`: segmen yang didekode lalu di-encode ulang; slash di akhir dipertahankan.
 */
export function resolveProxyPath(raw: string): ProxyPath {
  if (!raw || raw.includes("\\")) return { error: "invalid" };
  const trailingSlash = raw.endsWith("/");
  const parts = (trailingSlash ? raw.slice(0, -1) : raw).split("/");
  const segments: string[] = [];
  for (const part of parts) {
    let segment: string;
    try {
      segment = decodeURIComponent(part);
    } catch {
      return { error: "invalid" };
    }
    if (!segment || segment === "." || segment === ".." || /[/\\]/.test(segment)) {
      return { error: "invalid" };
    }
    segments.push(segment);
  }
  const decoded = segments.join("/").toLowerCase();
  if (BLOCKED_PATHS.some((blocked) => decoded === blocked || decoded.startsWith(`${blocked}/`))) {
    return { error: "blocked" };
  }
  return { path: segments.map(encodeURIComponent).join("/") + (trailingSlash ? "/" : "") };
}

// Header permintaan browser yang boleh diteruskan proxy generik `/api/backend/*`.
// Authorization, cookie, host, x-forwarded-*, dan X-Ritma-* dari browser tidak ikut.
const FORWARD_REQUEST_HEADERS = ["content-type", "accept", "accept-language"];

/** Header untuk proxy generik: allowlist + identitas klien + Bearer dari cookie httpOnly. */
export function forwardRequestHeaders(
  incoming: IncomingHeaders,
  token: string,
  secret: string | undefined = process.env.PROXY_SHARED_SECRET,
): Headers {
  const headers = new Headers();
  for (const name of FORWARD_REQUEST_HEADERS) {
    const value = incoming.get(name);
    if (value !== null) headers.set(name, value);
  }
  for (const [name, value] of Object.entries(clientIdentityHeaders(incoming, secret))) {
    headers.set(name, value);
  }
  headers.set("Authorization", `Bearer ${token}`);
  return headers;
}

export interface BackendRequest {
  method: string;
  url: string;
  headers: Headers;
  body?: ArrayBuffer | string;
}

const BODY_PRESERVING_REDIRECTS = new Set([307, 308]);

export async function fetchBackend({ method, url, headers, body }: BackendRequest): Promise<Response> {
  // Salinan baru per kirim: undici men-detach buffer yang dikirim.
  const send = (target: URL) =>
    fetch(target.href, {
      method,
      headers,
      body: body?.slice(0),
      cache: "no-store",
      redirect: "manual",
    });

  const requested = new URL(url);
  const response = await send(requested);
  const retry = slashRedirectTarget(requested, response);
  if (!retry) return response;

  // Dibaca habis, bukan `body.cancel()`: fetch milik Next bisa mengembalikan satu cabang
  // `tee()` dan cancel baru selesai kalau cabang lain juga di-cancel → request macet.
  await response.arrayBuffer();
  return send(retry);
}

function slashRedirectTarget(requested: URL, response: Response): URL | null {
  if (!BODY_PRESERVING_REDIRECTS.has(response.status)) return null;
  const location = response.headers.get("location");
  if (!location) return null;

  let redirected: URL;
  try {
    redirected = new URL(location, requested);
  } catch {
    return null;
  }

  const { pathname } = requested;
  const twin = pathname.endsWith("/") ? pathname.slice(0, -1) : `${pathname}/`;
  if (redirected.pathname !== twin || redirected.search !== requested.search) return null;

  const retry = new URL(requested);
  retry.pathname = twin;
  return retry;
}
