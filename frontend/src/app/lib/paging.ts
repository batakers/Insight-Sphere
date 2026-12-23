/** Every row of a list the server cuts into pages: asks until a page is not full. */
export async function fetchAllPages<T>(
  fetchPage: (skip: number, limit: number) => Promise<T[]>,
  pageSize: number,
): Promise<T[]> {
  const rows: T[] = [];
  for (;;) {
    const page = await fetchPage(rows.length, pageSize);
    rows.push(...page);
    if (page.length < pageSize) return rows;
  }
}
