import assert from "node:assert/strict";
import test from "node:test";

const { collectOffsetPages } = await import("../../src/app/lib/recent-pages.ts");

test("mengambil halaman sampai habis, dan menandai kalau batas tercapai", async () => {
  const pager = (count) => async (skip, limit) => Array.from({ length: count }, (_, i) => i).slice(skip, skip + limit);
  const options = { pageSize: 500, maxPages: 3 };
  const small = await collectOffsetPages(pager(1_284), options);
  assert.deepEqual([small.items.length, small.truncated], [1_284, false]);
  const many = await collectOffsetPages(pager(1_501), options);
  assert.deepEqual([many.items.length, many.truncated], [1_500, true]);
  // Kelipatan pas di bawah batas: halaman kosong terakhir menutup daftar.
  const exact = await collectOffsetPages(pager(1_000), options);
  assert.deepEqual([exact.items.length, exact.truncated], [1_000, false]);
});
