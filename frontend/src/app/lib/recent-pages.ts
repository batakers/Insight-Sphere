/**
 * Collect the newest items of a paged list until they are older than a cut-off.
 *
 * Used by Beranda for `GET /finance/cash-sessions`, which pages from the newest
 * `start_time`. The page cap keeps the request bounded; when the cap stops the
 * walk while items are still inside the window, `truncated` says so, so the
 * caller can mark the numbers as incomplete instead of implying all is well.
 *
 * No imports, so `node --test` can load it.
 */
export interface RecentPages<T> {
  items: T[];
  /** The page cap was reached while the list still had items inside the window. */
  truncated: boolean;
}

export async function collectRecentPages<T>(
  fetchPage: (offset: number, limit: number) => Promise<{ items: T[]; total: number }>,
  startMs: (item: T) => number,
  sinceMs: number,
  { pageSize = 200, maxPages = 5 }: { pageSize?: number; maxPages?: number } = {},
): Promise<RecentPages<T>> {
  const items: T[] = [];
  for (let page = 0; page < maxPages; page += 1) {
    const result = await fetchPage(page * pageSize, pageSize);
    items.push(...result.items);
    const last = result.items[result.items.length - 1];
    const lastStart = last ? startMs(last) : Number.NaN;
    const reachedEnd = !last || items.length >= result.total || !(lastStart >= sinceMs);
    if (reachedEnd) return { items, truncated: false };
  }
  return { items, truncated: true };
}

/**
 * Collect a list that pages by offset and gives no total (`GET /transactions/`).
 * A page shorter than the limit is the last one.
 */
export async function collectOffsetPages<T>(
  fetchPage: (skip: number, limit: number) => Promise<T[]>,
  { pageSize, maxPages }: { pageSize: number; maxPages: number },
): Promise<RecentPages<T>> {
  const items: T[] = [];
  for (let page = 0; page < maxPages; page += 1) {
    const rows = await fetchPage(page * pageSize, pageSize);
    items.push(...rows);
    if (rows.length < pageSize) return { items, truncated: false };
  }
  return { items, truncated: true };
}
