/**
 * Kirim request dari proxy `/api/backend/*` ke backend FastAPI.
 *
 * Next.js membuang garis miring di akhir path (`/api/backend/transactions/` → 308
 * → `/api/backend/transactions`), jadi proxy meneruskan `/transactions`, dan FastAPI
 * menjawab 307 ke `/transactions/` karena route-nya didaftarkan dengan garis miring.
 * `fetch` di Node tidak bisa mengirim ulang body ArrayBuffer saat mengikuti redirect
 * itu ("detached ArrayBuffer"), sehingga proxy menjawab 503 untuk checkout POS.
 *
 * Karena itu redirect tidak diikuti otomatis. Redirect 307/308 yang hanya menambah
 * atau membuang garis miring di akhir path diikuti sekali, ke URL backend yang sama
 * (scheme dan host dari BACKEND_URL, bukan dari header `Location`), dengan salinan
 * body baru. Redirect lain dikembalikan apa adanya.
 *
 * Modul ini sengaja tanpa import supaya bisa dites langsung dengan node:test.
 */

export interface BackendRequest {
  method: string;
  headers: Headers;
  body?: ArrayBuffer;
}

const METHOD_PRESERVING_REDIRECTS = new Set([307, 308]);

const withoutTrailingSlash = (pathname: string): string => pathname.replace(/\/+$/, "");

/**
 * URL tujuan kalau `response` adalah redirect garis miring untuk `requestedUrl`,
 * selain itu `null`. Tujuan selalu memakai origin dan query string `requestedUrl`.
 */
export function trailingSlashRedirectTarget(
  requestedUrl: string,
  response: { status: number; headers: Headers },
): string | null {
  if (!METHOD_PRESERVING_REDIRECTS.has(response.status)) return null;
  const location = response.headers.get("location");
  if (!location) return null;

  const requested = new URL(requestedUrl);
  const target = new URL(location, requested);
  if (target.pathname === requested.pathname) return null;
  if (withoutTrailingSlash(target.pathname) !== withoutTrailingSlash(requested.pathname)) return null;

  const retry = new URL(requested);
  retry.pathname = target.pathname;
  return retry.toString();
}

export async function fetchBackend(url: string, request: BackendRequest): Promise<Response> {
  const send = (target: string) =>
    fetch(target, {
      method: request.method,
      headers: request.headers,
      // Salinan baru per percobaan: fetch melepas (detach) ArrayBuffer yang dikirim.
      body: request.body === undefined ? undefined : request.body.slice(0),
      cache: "no-store",
      redirect: "manual",
    });

  const response = await send(url);
  const retryUrl = trailingSlashRedirectTarget(url, response);
  if (retryUrl === null) return response;

  // Habiskan body redirect (kosong) sebelum mengirim ulang. Jangan `body.cancel()`:
  // untuk GET, fetch Next.js mengembalikan cabang `tee()` dari respons yang disimpan
  // dedupe cache-nya, dan cancel menunggu cabang lain itu sehingga request menggantung.
  await response.arrayBuffer().catch(() => undefined);
  return send(retryUrl);
}
