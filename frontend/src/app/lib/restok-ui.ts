/**
 * Saran restok class tokens (Ritma, board "Saran restok")
 * =======================================================
 * The frame of Promo (list card, right panel or sheet). Only the stock tags,
 * the weekly bars, and the sum are added here.
 */
import { PROMO } from "./promo-ui";
import { SHIFT_KAS } from "./shift-kas-ui";

export const RESTOK = {
  ...PROMO,
  strong: "font-medium",
  stock: "flex items-center justify-end gap-2 tabular-nums",
  listEnd: SHIFT_KAS.listEnd,
  listChoose: "flex shrink-0 cursor-pointer items-start border-b border-border-divider py-3.5 pr-2 pl-3",

  /* ---------- Panel ---------- */
  panelMeta: "mt-0.5 mb-0 text-small text-text-secondary",
  facts3: "m-0 grid grid-cols-3 gap-2",
  fact: "rounded-2xl border border-border-panel px-3 py-2.5",
  factLabel: "m-0 text-caption text-text-secondary",
  factValue: "m-0 mt-0.5 text-body-lg font-medium tabular-nums",
  box: "rounded-2xl border border-border-panel px-3.5 py-3",
  boxTitle: "m-0 mb-2 text-caption text-text-secondary",
  transferRow: "flex min-h-14 items-center justify-between gap-3 border-b border-border-divider py-2 last:border-b-0",
  sum: "m-0 text-body leading-normal tabular-nums",
  /** The chosen items, above the bottom edge while the list scrolls. */
  basket:
    "sticky bottom-2 z-10 flex flex-wrap items-center gap-2 rounded-3xl border border-border-panel bg-bg-panel px-4 py-2.5 shadow-e2",
  basketFacts: "m-0 min-w-0 flex-[1_1_12rem] text-body font-medium tabular-nums",
  basketError: "block text-caption font-normal text-danger-text",

  total: "m-0 font-display text-display-md font-extrabold whitespace-nowrap tabular-nums",
} as const;
