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
  sectionLabel: INVENTARIS.sectionLabel,
  formPair: INVENTARIS.formPair,

  tierLine: "text-caption text-text-secondary",
  tags: "mt-1.5 flex flex-wrap gap-1.5",

  priceRow: "flex min-h-11 items-center justify-between gap-3 border-b border-border-divider text-body last:border-b-0",
  priceValue: "m-0 font-medium tabular-nums",
  tier: "grid grid-cols-[1fr_1fr_auto] items-end gap-2",
} as const;
