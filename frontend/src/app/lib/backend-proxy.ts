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
 * Modul ini sengaja tanpa import supaya bisa dites langsung dengan node:test.
 */

export interface BackendRequest {
  method: string;
  url: string;
  headers: Headers;
  body?: ArrayBuffer;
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
