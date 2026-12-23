import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = fileURLToPath(new URL("../..", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");

const p3Files = [
  "src/app/components/ai/ForecastRows.tsx",
  "src/app/components/ai/ForecastDetail.tsx",
  "src/app/components/pos/PaymentModal.tsx",
  "src/app/components/NotificationCenter.tsx",
];

test("P3 removes arbitrary radius classes from audited components", () => {
  const offenders = p3Files.flatMap((file) => {
    const source = read(file);
    const matches = source.match(/\brounded-\[[^\]]+\]/g) ?? [];
    return matches.map((match) => `${file}: ${match}`);
  });

  assert.deepEqual(offenders, []);
});

test("P3 removes raw receipt colors from the payment modal", () => {
  const paymentModal = read("src/app/components/pos/PaymentModal.tsx");
  const receipt = read("src/app/lib/pos-receipt.ts");

  assert.doesNotMatch(paymentModal, /#000\b/);
  assert.doesNotMatch(receipt, /#000\b/);
  assert.match(receipt, /RECEIPT_PRINT/);
});
