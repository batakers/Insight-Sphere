/**
 * `limit` for the login-history proxy (R9). No imports, so `node --test` can
 * load it. Only a plain whole number is forwarded to the backend (which
 * accepts 1-100); anything else, such as "1e3", "-5", or "5&user_id=x", falls
 * back to the default instead of being pasted into the backend URL.
 */
export const DEFAULT_HISTORY_LIMIT = 20;
export const MAX_HISTORY_LIMIT = 100;

export function clampHistoryLimit(raw: string | null): number {
  if (raw === null || !/^[0-9]+$/.test(raw)) return DEFAULT_HISTORY_LIMIT;
  return Math.min(MAX_HISTORY_LIMIT, Math.max(1, Number(raw)));
}
