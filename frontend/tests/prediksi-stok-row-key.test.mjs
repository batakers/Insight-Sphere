import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = fileURLToPath(new URL("..", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");
const source = read("src/app/components/pages/PrediksiStokPage.tsx");
// Pemetaan baris API pindah ke modul view supaya bisa dites (cek sisa desain lama, 21 Des 2026).
const view = read("src/app/lib/prediksi-stok-view.ts");

test("prediction table rows use unique prediction log identity, not display product id", () => {
  assert.match(view, /rowKey:\s*p\.id/);
  assert.match(source, /<tr key=\{p\.rowKey\}/);
  assert.doesNotMatch(source, /<tr key=\{p\.id\}/);
});
