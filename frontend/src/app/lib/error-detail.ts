/**
 * A readable message from a FastAPI `detail` (security review R9). No imports,
 * so `node --test` can load it.
 *
 *   - a string: as it is;
 *   - a 422 list (`[{ loc, msg, type }]`): the first `msg`, never "[object Object]";
 *   - an object with `message` (structured errors such as CABANG_TIDAK_VALID).
 *
 * Screens still map errors to their own i18n text; this is the fallback text
 * carried by `ApiError.message`.
 */
export function errorDetailMessage(detail: unknown, fallback: string): string {
  if (typeof detail === "string") return detail.trim() ? detail : fallback;
  if (Array.isArray(detail)) {
    for (const item of detail) {
      const msg = item && typeof item === "object" ? (item as { msg?: unknown }).msg : undefined;
      if (typeof msg === "string" && msg.trim()) return msg;
    }
    return fallback;
  }
  if (detail && typeof detail === "object") {
    const message = (detail as { message?: unknown }).message;
    if (typeof message === "string" && message.trim()) return message;
  }
  return fallback;
}
