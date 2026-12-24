/**
 * Promo class tokens (Ritma, SPEC 4.1 and 4.8, Tahap 4)
 * =====================================================
 * The frame of Layanan (list, right panel). Only the picker and the price
 * preview are added here; buttons, fields, tabs, and tags come from
 * `components/ui/`.
 */
import { LAYANAN } from "./layanan-ui";

export const PROMO = {
  ...LAYANAN,
  meta: "mt-0.5 block text-caption break-words text-text-secondary",
  cut: "font-medium whitespace-nowrap",

  chips: "m-0 flex list-none flex-wrap gap-1.5 p-0",
  chip: "flex min-h-11 max-w-full items-center gap-1 rounded-full bg-bg-muted pl-3.5 text-small",
  options: "m-0 flex max-h-60 list-none flex-col overflow-y-auto overscroll-contain rounded-xl border border-border-divider p-1",
  option:
    "pressable flex min-h-11 w-full items-center justify-between gap-3 rounded-lg px-3 text-left text-body " +
    "hover:bg-bg-muted",
  optionPrice: "shrink-0 text-small text-text-secondary tabular-nums",

  preview: "rounded-2xl bg-bg-muted px-3.5 py-2.5",
  previewRow: "flex items-center justify-between gap-3 py-1 text-body",
  previewPrice: "shrink-0 font-medium tabular-nums",
  previewBefore: "mr-1.5 font-normal text-text-secondary",
  confirm: "flex flex-col gap-2.5 rounded-2xl bg-warning-bg px-3.5 py-3 text-small text-warning-text",
} as const;
