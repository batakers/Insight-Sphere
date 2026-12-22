import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

/*
 * Review R4: hasil bayar yang tidak pasti (timeout, jaringan, 5xx).
 * `client_txn_id` yang sama dikirim lagi sampai server menjawab, dan pesanan
 * yang sudah berubah tidak boleh menerima penjualan lama sebagai miliknya.
 */

const root = fileURLToPath(new URL("../..", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");

const pending = await import("../../src/app/lib/pos-pending-checkout.ts");
const checkoutErrors = await import("../../src/app/lib/checkout-errors.ts");

const line = (product_id, quantity) => ({ product_id, quantity });
const apiError = (status, detail) =>
  Object.assign(new Error(typeof detail === "string" ? detail : detail?.message ?? "error"), {
    status,
    raw: { detail },
  });
let counter = 0;
const newId = () => `new-${++counter}`;
const T0 = "2026-12-21T07:31:00.000Z";
const NOW = new Date(T0);
const LATER = new Date("2026-12-21T08:00:00.000Z");

/* -------------------------------------------------------------------------
 * Sidik penjualan
 * -----------------------------------------------------------------------*/

test("the sale fingerprint ignores line order and split lines", () => {
  const a = pending.saleFingerprint([line("p-1", 2), line("p-2", 1)], "CASH");
  const b = pending.saleFingerprint([line("p-2", 1), line("p-1", 1), line("p-1", 1)], "CASH");

  assert.equal(a, b);
});

test("the sale fingerprint changes with items, quantities, and method", () => {
  const base = pending.saleFingerprint([line("p-1", 2)], "CASH");

  assert.notEqual(pending.saleFingerprint([line("p-1", 3)], "CASH"), base);
  assert.notEqual(pending.saleFingerprint([line("p-1", 2), line("p-2", 1)], "CASH"), base);
  assert.notEqual(pending.saleFingerprint([line("p-1", 2)], "QRIS"), base);
});

/* -------------------------------------------------------------------------
 * Id yang dikirim
 * -----------------------------------------------------------------------*/

test("a sale without a pending result gets a new client_txn_id", () => {
  const attempt = pending.checkoutAttempt(null, "fp-a", () => "fresh-id");

  assert.deepEqual(attempt, { clientTxnId: "fresh-id", fingerprint: "fp-a", reusesPending: false, sameSale: true });
});

test("the same sale after an unclear result reuses the pending id", () => {
  const unclear = { clientTxnId: "old-id", fingerprint: "fp-a", status: "unclear", recorded: null, startedAt: T0 };
  const attempt = pending.checkoutAttempt(unclear, "fp-a", newId);

  assert.equal(attempt.clientTxnId, "old-id");
  assert.equal(attempt.reusesPending, true);
  assert.equal(attempt.sameSale, true);
});

test("a changed sale after an unclear result still sends the pending id first", () => {
  const unclear = { clientTxnId: "old-id", fingerprint: "fp-a", status: "unclear", recorded: null, startedAt: T0 };
  const attempt = pending.checkoutAttempt(unclear, "fp-b", newId);

  assert.equal(attempt.clientTxnId, "old-id");
  assert.equal(attempt.reusesPending, true);
  assert.equal(attempt.sameSale, false);
});

/* -------------------------------------------------------------------------
 * Setelah jawaban server
 * -----------------------------------------------------------------------*/

const attemptA = { clientTxnId: "id-a", fingerprint: "fp-a" };

test("a recorded sale or a definite rejection clears the pending id", () => {
  const unclear = { clientTxnId: "id-a", fingerprint: "fp-a", status: "unclear", recorded: null, startedAt: T0 };

  assert.equal(pending.nextPending(unclear, attemptA, "success"), null);
  assert.equal(pending.nextPending(unclear, attemptA, "rejected"), null);
  assert.equal(pending.nextPending(null, attemptA, "rejected"), null);
});

test("an uncertain result keeps the id and the first fingerprint", () => {
  const first = pending.nextPending(null, attemptA, "uncertain", null, NOW);
  assert.deepEqual(first, {
    clientTxnId: "id-a",
    fingerprint: "fp-a",
    status: "unclear",
    recorded: null,
    startedAt: T0,
  });

  // Percobaan berikutnya tidak menggeser kapan hasil tidak pasti dimulai.
  const again = pending.nextPending(first, { clientTxnId: "id-a", fingerprint: "fp-b" }, "uncertain", null, LATER);
  assert.deepEqual(again, first);
});

test("a 409 for a reused id keeps the id and remembers the stored sale", () => {
  const unclear = { clientTxnId: "id-a", fingerprint: "fp-a", status: "unclear", recorded: null, startedAt: T0 };
  const next = pending.nextPending(
    unclear,
    { clientTxnId: "id-a", fingerprint: "fp-b" },
    "already_recorded",
    { transactionId: "f1dc341a-9b2c-4d6e-8f00-123456789abc", total: 95_250 },
    LATER,
  );

  assert.deepEqual(next, {
    clientTxnId: "id-a",
    fingerprint: "fp-a",
    status: "recorded",
    recorded: { transactionId: "f1dc341a-9b2c-4d6e-8f00-123456789abc", total: 95_250 },
    startedAt: T0,
  });
});

/* -------------------------------------------------------------------------
 * Catatan di dekat Bayar
 * -----------------------------------------------------------------------*/

test("the unclear notice stays when the cart changes, and says so", () => {
  const unclear = { clientTxnId: "id-a", fingerprint: "fp-a", status: "unclear", recorded: null, startedAt: T0 };

  assert.deepEqual(pending.pendingNotice(unclear, "fp-a"), { kind: "unclear", changed: false, startedAt: T0 });
  assert.deepEqual(pending.pendingNotice(unclear, "fp-b"), { kind: "unclear", changed: true, startedAt: T0 });
  assert.deepEqual(pending.pendingNotice(unclear, ""), { kind: "unclear", changed: true, startedAt: T0 });
  assert.equal(pending.pendingNotice(null, "fp-a"), null);
});

test("the recorded notice carries the stored total and transaction id", () => {
  const recorded = {
    clientTxnId: "id-a",
    fingerprint: "fp-a",
    status: "recorded",
    recorded: { transactionId: "f1dc341a-9b2c-4d6e-8f00-123456789abc", total: 95_250 },
    startedAt: T0,
  };

  assert.deepEqual(pending.pendingNotice(recorded, "fp-b"), {
    kind: "recorded",
    total: 95_250,
    transactionId: "f1dc341a-9b2c-4d6e-8f00-123456789abc",
  });
});

test("the recorded notice of another branch has no total or number", () => {
  const recorded = {
    clientTxnId: "id-a",
    fingerprint: "fp-a",
    status: "recorded",
    recorded: { transactionId: null, total: null },
    startedAt: T0,
  };

  assert.deepEqual(pending.pendingNotice(recorded, "fp-b"), { kind: "recorded", total: null, transactionId: null });
});

/* -------------------------------------------------------------------------
 * Disimpan di perangkat: bertahan saat halaman dimuat ulang atau masuk lagi
 * -----------------------------------------------------------------------*/

test("the pending id is written before the request, so a reload mid-request keeps it", () => {
  const written = pending.pendingBeforeSend(null, { clientTxnId: "id-a", fingerprint: "fp-a" }, NOW);
  assert.deepEqual(written, {
    clientTxnId: "id-a",
    fingerprint: "fp-a",
    status: "unclear",
    recorded: null,
    startedAt: T0,
  });

  // Yang sudah tertunda (belum jelas atau sudah tercatat) tidak diganti.
  const unclear = { clientTxnId: "id-a", fingerprint: "fp-a", status: "unclear", recorded: null, startedAt: T0 };
  assert.equal(pending.pendingBeforeSend(unclear, { clientTxnId: "id-a", fingerprint: "fp-b" }, LATER), unclear);
  const recorded = { ...unclear, status: "recorded", recorded: { transactionId: "t-1", total: 9_500 } };
  assert.equal(pending.pendingBeforeSend(recorded, { clientTxnId: "id-a", fingerprint: "fp-b" }, LATER), recorded);
});

test("the storage key is scoped to the user and the store", () => {
  const key = pending.pendingStorageKey("user-1", 1);

  assert.equal(key, pending.pendingStorageKey("user-1", 1));
  assert.notEqual(key, pending.pendingStorageKey("user-2", 1));
  assert.notEqual(key, pending.pendingStorageKey("user-1", 2));
  assert.notEqual(pending.pendingStorageKey("user-1", null), key);
});

test("a stored pending checkout survives a round trip", () => {
  const unclear = { clientTxnId: "id-a", fingerprint: "CASH|p-1:2", status: "unclear", recorded: null, startedAt: T0 };
  const recorded = { ...unclear, status: "recorded", recorded: { transactionId: "t-1", total: 9_500 } };
  const otherBranch = { ...unclear, status: "recorded", recorded: { transactionId: null, total: null } };

  for (const value of [unclear, recorded, otherBranch]) {
    assert.deepEqual(pending.parseStoredPending(pending.serializePending(value)), value);
  }
});

test("damaged or foreign stored values are ignored", () => {
  const good = { clientTxnId: "id-a", fingerprint: "fp-a", status: "unclear", recorded: null, startedAt: T0 };
  const bad = [
    null,
    "",
    "not json",
    "[]",
    "{}",
    JSON.stringify({ ...good, clientTxnId: "" }),
    JSON.stringify({ ...good, clientTxnId: 42 }),
    JSON.stringify({ ...good, fingerprint: undefined }),
    JSON.stringify({ ...good, status: "done" }),
    JSON.stringify({ ...good, startedAt: "yesterday" }),
    JSON.stringify({ ...good, status: "recorded", recorded: null }),
    JSON.stringify({ ...good, status: "recorded", recorded: { transactionId: 7, total: "x" } }),
  ];
  for (const raw of bad) {
    assert.equal(pending.parseStoredPending(raw), null, String(raw));
  }
});

test("useCheckout restores the pending checkout of this user and store on load", () => {
  const hook = read("src/app/hooks/useCheckout.ts");

  // Cabangnya cabang shift yang terbuka (SPEC 4.3), diberikan oleh halaman Kasir.
  assert.match(hook, /pendingStorageKey\(user\.id, storeNbr\)/);
  assert.match(hook, /parseStoredPending\(window\.localStorage\.getItem\(/);
  assert.match(hook, /window\.localStorage\.setItem\(key, serializePending\(/);
  assert.match(hook, /window\.localStorage\.removeItem\(key\)/);
  // Ditulis sebelum dikirim, supaya muat ulang di tengah permintaan tidak menghilangkannya.
  const before = hook.indexOf("pendingBeforeSend(");
  assert.ok(before > 0, "pendingBeforeSend is used");
  assert.ok(before < hook.indexOf("transactionService.createTransaction("));
});

test("the unclear notice says since when the result is unclear", () => {
  const cart = read("src/app/components/pos/CartPanel.tsx");

  assert.match(cart, /notice\.startedAt/);
  assert.match(cart, /t\("kasir\.pending\.unclear\.since"/);
});

/* -------------------------------------------------------------------------
 * Jenis gagal dari server
 * -----------------------------------------------------------------------*/

test("network errors, timeouts, and 5xx are uncertain", () => {
  assert.equal(checkoutErrors.classifyCheckoutFailure(new TypeError("fetch failed")).outcome, "uncertain");
  for (const status of [408, 500, 502, 503, 504]) {
    assert.equal(checkoutErrors.classifyCheckoutFailure(apiError(status, "x")).outcome, "uncertain", `${status}`);
  }
});

test("a 409 TRANSAKSI_SUDAH_TERCATAT is an already recorded sale with its id and total", () => {
  const result = checkoutErrors.classifyCheckoutFailure(
    apiError(409, {
      code: "TRANSAKSI_SUDAH_TERCATAT",
      message: "client_txn_id is already recorded for a different sale",
      client_txn_id: "id-a",
      transaction_id: "t-1",
      total_amount: 95_250,
    }),
  );

  assert.deepEqual(result, { outcome: "already_recorded", recorded: { transactionId: "t-1", total: 95_250 } });
});

test("other 4xx answers are definite rejections", () => {
  for (const status of [400, 403, 409, 422]) {
    const result = checkoutErrors.classifyCheckoutFailure(apiError(status, { code: "STOK_TIDAK_CUKUP" }));
    assert.equal(result.outcome, "rejected", `${status}`);
    assert.equal(result.recorded, null);
  }
});

/* -------------------------------------------------------------------------
 * Pemakaian di Kasir
 * -----------------------------------------------------------------------*/

test("useCheckout sends the pending id and updates it from the server answer", () => {
  const hook = read("src/app/hooks/useCheckout.ts");

  assert.match(hook, /saleFingerprint\(items, paymentMethod, discount\?\.pcts\);\s+const attempt = checkoutAttempt\(pending, fingerprint/);
  assert.match(hook, /client_txn_id: attempt\.clientTxnId/);
  assert.match(hook, /classifyCheckoutFailure\(error\)/);
  assert.match(hook, /nextPending\(/);
  assert.match(hook, /startNewTransaction/);
});

test("the Kasir shows the pending notice near Bayar with a way to start a new transaction", () => {
  const kasir = read("src/app/components/pages/KasirPage.tsx");
  const cart = read("src/app/components/pos/CartPanel.tsx");

  assert.match(kasir, /pendingNotice\(checkout\.pending, saleFingerprint\(cart\.items, payment\.method, discount\?\.pcts\)\)/);
  assert.match(cart, /t\("kasir\.pending\.unclear\.title"\)/);
  assert.match(cart, /t\("kasir\.pending\.recorded\.title"/);
  assert.match(cart, /onClick=\{onStartNewTransaction\}/);
  assert.match(cart, /t\("kasir\.pending\.view_history"\)/);
  assert.match(cart, /shortTransactionCode\(notice\.transactionId\)/);
  // Catatan berada sebelum tombol Bayar.
  assert.ok(cart.indexOf("kasir.pending.unclear.title") < cart.indexOf('t("kasir.pay.button"'));
});
