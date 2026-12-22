/**
 * Riwayat transaksi class tokens (Ritma, SPEC 7 Tahap 2)
 * ======================================================
 * The boards "Riwayat transaksi" and "Transaksi HP" have the same frame as
 * Shift & kas (facts, tabs, filter row with a date, table card, detail panel),
 * so only the transaction number and the marks are added here.
 */
import { SHIFT_KAS } from "./shift-kas-ui";

export const RIWAYAT = {
  ...SHIFT_KAS,

  /** Transaction number (board `.mono`). */
  code: "font-mono text-mono",
  codeTitle: "m-0 font-mono text-title font-medium break-all",
  /** Discount mark (board `.tag`): grey, because a discount is not a problem. */
  tag: "inline-block max-w-full truncate rounded-full bg-bg-muted px-2 py-1 align-middle text-caption text-text-strong",
  /** On the grey selected row the mark turns white. */
  tagSelected: "bg-bg-panel",
  listTime: "w-11 shrink-0 self-start pt-px text-small text-text-secondary tabular-nums",
  /** Wraps instead of cutting off: the payment method is the last part. */
  listMeta: "mt-0.5 block text-caption text-text-secondary",
  listTotal: "shrink-0 self-start text-body font-medium whitespace-nowrap tabular-nums",

  total: "m-0 font-display text-display-md font-extrabold whitespace-nowrap tabular-nums",
  people: "m-0 flex list-none flex-col gap-2 p-0",
  person: "flex items-center gap-3 text-body",

  items: "m-0 flex list-none flex-col gap-2.5 p-0",
  item: "flex items-baseline justify-between gap-3 text-body",
  itemName: "block break-words",
  itemMeta: "block text-caption text-text-secondary tabular-nums",
  itemSkeleton: "block h-9 rounded-lg bg-bg-muted",
} as const;
