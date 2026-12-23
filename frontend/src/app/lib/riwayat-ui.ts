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

  /** Refund mark (board): red, because money went out of the drawer. */
  tagRefund: "bg-danger-bg text-danger-text",
  tags: "flex flex-wrap items-center gap-1",
  chipRefund: "bg-danger-bg text-danger-text",
  refunds: "m-0 flex list-none flex-col gap-3 p-0",

  /* ---------- Refund dialog ---------- */
  /** Number between − and +: typed for large orders, such as 120 sheets. */
  quantityInput:
    "h-11 w-13 rounded-xl border border-border-input bg-bg-field px-1 text-center text-body font-medium tabular-nums " +
    "text-text-primary outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring",
  checkRow: "flex min-h-11 cursor-pointer items-center gap-2.5 self-start pr-2 text-small text-text-strong",
  checkbox: "size-5 shrink-0 cursor-pointer accent-action-ink",
} as const;
