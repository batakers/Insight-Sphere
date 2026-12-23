/**
 * Saran restok class tokens (Ritma, board "Saran restok")
 * =======================================================
 * The frame of Promo (list card, right panel or sheet). Only the stock tags,
 * the weekly bars, and the sum are added here.
 */
import { PROMO } from "./promo-ui";
import { SHIFT_KAS } from "./shift-kas-ui";

const TAG = "inline-block rounded-full px-2 py-0.5 text-caption whitespace-nowrap";

export const RESTOK = {
  ...PROMO,
  thEnd: "text-right",
  number: "text-right whitespace-nowrap tabular-nums",
  strong: "font-medium",
  state: {
    out: `${TAG} bg-danger-bg text-danger-text`,
    critical: `${TAG} bg-warning-bg text-warning-text`,
    reorder: `${TAG} bg-bg-muted text-text-strong`,
  },
  stock: "flex items-center justify-end gap-2 tabular-nums",
  listEnd: SHIFT_KAS.listEnd,
  choose: "w-10",
  listChoose: "flex shrink-0 cursor-pointer items-start border-b border-border-divider py-3.5 pr-2 pl-3",

  /* ---------- Panel ---------- */
  panelMeta: "mt-0.5 mb-0 text-small text-text-secondary",
  facts3: "m-0 grid grid-cols-3 gap-2",
  fact: "rounded-2xl border border-border-panel px-3 py-2.5",
  factLabel: "m-0 text-caption text-text-secondary",
  factValue: "m-0 mt-0.5 text-body-lg font-medium tabular-nums",
  box: "rounded-2xl border border-border-panel px-3.5 py-3",
  boxTitle: "m-0 mb-2 text-caption text-text-secondary",
  bars: "m-0 grid list-none grid-cols-4 items-end gap-3 p-0",
  barColumn: "flex flex-col items-center gap-1 text-caption text-text-secondary tabular-nums",
  barTrack: "flex h-20 w-full items-end",
  /** Grey block with a charcoal cap, like the bars in Laporan. */
  bar: "w-full rounded-t-md border-t-3 border-action-ink bg-bg-muted",
  barEmpty: "w-full border-t border-border-divider",
  barSold: "text-text-primary",
  transferRow: "flex min-h-14 items-center justify-between gap-3 border-b border-border-divider py-2 last:border-b-0",
  sum: "m-0 text-body leading-normal tabular-nums",
  /** The chosen items, above the bottom edge while the list scrolls. */
  basket:
    "sticky bottom-2 z-10 flex flex-wrap items-center gap-2 rounded-3xl border border-border-panel bg-bg-panel px-4 py-2.5 shadow-e2",
  basketFacts: "m-0 min-w-0 flex-[1_1_12rem] text-body font-medium tabular-nums",
  basketError: "block text-caption font-normal text-danger-text",
  basketButton: PROMO.primaryButton,

  /* ---------- Beranda ---------- */
  /** The one lime card on Beranda: charcoal text in both modes. */
  hero: "flex flex-col gap-3 rounded-3xl bg-brand-lime px-5 py-4.5 text-on-lime",
  heroTop: "flex flex-wrap items-center justify-between gap-2",
  heroTitle: "m-0 flex items-center gap-2 text-small font-medium",
  heroText: "m-0 font-display text-display-md font-extrabold leading-tight",
  heroEnd: "flex items-center justify-between gap-3",
  heroLink:
    "pressable flex size-11 shrink-0 items-center justify-center rounded-full bg-on-lime text-brand-lime hover:opacity-90",

  total: "m-0 font-display text-display-md font-extrabold whitespace-nowrap tabular-nums",
} as const;
