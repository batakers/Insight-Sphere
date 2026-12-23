/**
 * Layanan class tokens (Ritma, SPEC 4.8, Tahap 4)
 * ===============================================
 * The frame of Inventaris (list card, right panel or sheet). Only the price
 * tiers, the branch switches, and the tags are added here.
 */
import { INVENTARIS } from "./inventaris-ui";
import { PENGGUNA } from "./pengguna-ui";

export const LAYANAN = {
  ...PENGGUNA,
  tabs: INVENTARIS.tabs,
  sectionLabel: INVENTARIS.sectionLabel,
  formPair: INVENTARIS.formPair,
  branchRow: INVENTARIS.branchRow,

  sku: "mt-0.5 block text-caption text-text-secondary",
  priceEnd: "flex shrink-0 flex-col items-end gap-0.5 text-right text-body tabular-nums",
  tierLine: "text-caption text-text-secondary",
  tags: "mt-1.5 flex flex-wrap gap-1.5",
  tagWait: "rounded-full bg-bg-muted px-2 py-0.5 text-caption text-text-strong",
  tagOff: "rounded-full bg-warning-bg px-2 py-0.5 text-caption text-warning-text",

  priceRow: "flex min-h-11 items-center justify-between gap-3 border-b border-border-divider text-body last:border-b-0",
  priceValue: "m-0 font-medium tabular-nums",
  check: "flex min-h-11 cursor-pointer items-center justify-between gap-3 text-body",
  checkbox:
    "size-5 shrink-0 cursor-pointer accent-action-ink outline-none focus-visible:outline-2 " +
    "focus-visible:outline-offset-2 focus-visible:outline-focus-ring disabled:cursor-not-allowed",
  tier: "grid grid-cols-[1fr_1fr_auto] items-end gap-2",
} as const;
