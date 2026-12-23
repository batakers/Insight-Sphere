/**
 * Toko & struk rules (SPEC 4.15, Tahap 4)
 * =======================================
 * Pure functions between the store settings and the receipt: the form, what
 * changed, and the head and foot of a receipt. Tested in `tests/ui/toko.test.mjs`.
 *
 * No value imports (types only), so `node --test` can load this file.
 */
import type { ReceiptStore } from "./pos-receipt";
import type { StoreSettings, StoreSettingsValues } from "./settings-client";

/** Same limits as the server. 24 letters fit one line on 58 mm paper. */
export const TOKO_RULES = { maxName: 80, maxReceiptName: 24, maxThanks: 60 } as const;

export function settingsForm(settings: StoreSettings): StoreSettingsValues {
  const { store_name, receipt_name, receipt_thanks, receipt_show_cashier, receipt_auto_print } = settings;
  return { store_name, receipt_name, receipt_thanks, receipt_show_cashier, receipt_auto_print };
}

/** The fields that differ from what is saved; spaces around a text do not count. */
export function changedSettings(saved: StoreSettings, form: StoreSettingsValues): (keyof StoreSettingsValues)[] {
  const same = (a: string | boolean, b: string | boolean) =>
    typeof a === "string" && typeof b === "string" ? a.trim() === b.trim() : a === b;
  return (Object.keys(form) as (keyof StoreSettingsValues)[]).filter((name) => !same(saved[name], form[name]));
}

/** Head and foot of the receipt. Without settings (still loading) the built-in texts apply. */
export function receiptStore(
  settings: StoreSettingsValues | null,
  sale: { branchName: string | null; cashierName: string | null },
): ReceiptStore {
  return {
    storeName: settings?.receipt_name.trim() || settings?.store_name.trim() || null,
    branchName: sale.branchName,
    cashierName: settings?.receipt_show_cashier === false ? null : sale.cashierName,
    thanks: settings?.receipt_thanks.trim() || null,
  };
}
