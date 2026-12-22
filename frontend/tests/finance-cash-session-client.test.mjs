import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = fileURLToPath(new URL("..", import.meta.url));
const source = readFileSync(join(root, "src/app/lib/finance-client.ts"), "utf8");

test("finance client exposes list and current-shift APIs", () => {
  assert.match(source, /export interface CashSessionListResponse/);
  assert.match(source, /export const fetchCashSessions/);
  assert.match(source, /export const fetchCurrentShift/);
});

test("openShift does not send cashier_id (backend takes the cashier from the token)", () => {
  const openShift = source.slice(
    source.indexOf("export const openShift"),
    source.indexOf("export const fetchCurrentShift"),
  );
  assert.match(source, /const SHIFTS = "\/finance\/cash-sessions"/);
  assert.match(openShift, /\$\{SHIFTS\}\/open/);
  assert.doesNotMatch(openShift, /cashier_id/);
  // The branch is a real `store_nbr`, never the old made-up UUID.
  assert.match(openShift, /store_nbr: storeNbr/);
  assert.doesNotMatch(source, /storeIdFromNbr|store_id/);
});

test("closing a shift is two requests: the blind count, then the close with its note", () => {
  assert.match(source, /\/count`[\s\S]*?actual_closing_balance: counted/);
  assert.match(source, /\/close`, \{ method: "PUT", body: \{ note \} \}/);
});
