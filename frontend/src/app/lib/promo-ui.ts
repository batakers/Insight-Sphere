/**
 * Promo class tokens (Ritma, SPEC 4.1 and 4.8, Tahap 4)
 * =====================================================
 * The frame of Layanan (list card, right panel or sheet), with the segmented
 * control of Pergerakan stok. Only the status, the picker, and the price
 * preview are added here.
 */
import { LAYANAN } from "./layanan-ui";
import { GERAK } from "./pergerakan-ui";

export const PROMO = {
  ...LAYANAN,
  segment: "flex w-full rounded-full bg-bg-muted p-1",
  segmentButton: GERAK.segmentButton,
  segmentActive: GERAK.segmentActive,

  meta: "mt-0.5 block text-caption break-words text-text-secondary",
  cut: "font-medium whitespace-nowrap",
  status: {
    running: "rounded-full bg-brand-lime px-2 py-0.5 text-caption whitespace-nowrap text-on-lime",
    scheduled: "rounded-full bg-bg-muted px-2 py-0.5 text-caption whitespace-nowrap text-text-strong",
    finished: "rounded-full border border-border-divider px-2 py-0.5 text-caption whitespace-nowrap text-text-secondary",
  },

  /** The picker search takes the whole width of the panel. */
  pickerSearch: `${LAYANAN.search} md:max-w-none md:flex-[1_1_100%]`,
  chips: "m-0 flex list-none flex-wrap gap-1.5 p-0",
  chip: "flex min-h-11 max-w-full items-center gap-1 rounded-full bg-bg-muted pl-3.5 text-small",
  chipRemove:
    "pressable flex size-11 shrink-0 items-center justify-center rounded-full text-text-secondary " +
    "hover:text-text-primary",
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
