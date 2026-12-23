/**
 * Pergerakan stok class tokens (Ritma, SPEC 4.6, Tahap 2)
 * =======================================================
 * The board "Pergerakan stok" has the frame of Shift & kas (facts, tabs, filter
 * row with a date, table card, right panel). Only the type tags, the source
 * switch, and the "Catat pergerakan" form are added here.
 */
import { SHIFT_KAS } from "./shift-kas-ui";
import type { GerakKind } from "./pergerakan-view";

const FOCUS = "outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";

const TAG = "inline-block rounded-full px-2 py-1 text-caption whitespace-nowrap";

export const GERAK = {
  ...SHIFT_KAS,

  /** Board `.seg`: grey pill, the pressed half is white. Full row on phones. */
  segment: "flex w-full rounded-full bg-bg-muted p-1 md:w-auto",
  segmentButton:
    "pressable flex min-h-11 flex-1 items-center justify-center rounded-full border border-transparent px-3.5 " +
    "text-body whitespace-nowrap text-text-strong md:flex-none " +
    FOCUS,
  segmentActive: "border-border-control bg-bg-panel font-medium text-text-primary",

  product: "block leading-tight",
  /** Wraps: the note is the reason of the record, so it is never cut off. */
  note: "mt-0.5 block text-caption break-words text-text-secondary",
  quantity: "text-right font-medium whitespace-nowrap tabular-nums",
  person: "flex items-center gap-2",

  listRow: "flex items-start gap-3 border-b border-border-divider px-2 py-3 last:border-b-0",
  listTime: "w-11 shrink-0 pt-1 text-small text-text-secondary tabular-nums",
  listEnd: "flex shrink-0 flex-col items-end gap-0.5 text-body tabular-nums",
  listStock: "text-caption text-text-secondary",

  /* ---------- Form ---------- */
  kinds: "flex flex-wrap gap-2",
  /** "Dari" and "Ke" of a transfer, side by side (board). */
  pair: "grid grid-cols-2 gap-2.5",
  kind:
    "pressable inline-flex min-h-11 cursor-pointer items-center rounded-full border border-border-control bg-bg-panel " +
    "px-4 text-body text-text-primary hover:bg-bg-muted has-[:focus-visible]:outline-2 " +
    "has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus-ring " +
    "has-[:checked]:border-transparent has-[:checked]:bg-action-ink has-[:checked]:font-medium has-[:checked]:text-on-ink",
  picked:
    "pressable flex min-h-14 w-full items-center gap-3 rounded-2xl border border-border-input bg-bg-field px-3 py-2 " +
    "text-left text-body hover:bg-bg-muted " +
    FOCUS,
  thumb: "size-9 shrink-0 rounded-xl bg-bg-muted object-cover",
  sku: "mt-0.5 block font-mono text-micro text-text-secondary",
  matches: "m-0 mt-2 flex list-none flex-col rounded-2xl border border-border-panel p-1",
  match:
    "pressable flex min-h-11 w-full items-center gap-3 rounded-xl px-2 py-2 text-left text-body hover:bg-bg-muted " + FOCUS,
  matchesMore: "px-2 py-2 text-caption text-text-secondary",
  stepper:
    "flex h-13 items-center justify-between rounded-full border border-border-input bg-bg-field px-1 " +
    "focus-within:outline-2 focus-within:outline-focus-ring has-[[aria-invalid=true]]:border-danger-text",
  stepperValue: "flex min-w-0 flex-1 items-center justify-center gap-1.5 text-body-lg font-medium",
  stepperInput:
    "w-20 min-w-0 border-0 bg-transparent text-right text-body-lg font-medium text-text-primary tabular-nums outline-none",
  stepperUnit: "min-w-8 text-left text-body font-normal text-text-secondary",
  preview: "flex flex-wrap items-baseline justify-between gap-2 rounded-2xl bg-bg-readonly px-3.5 py-3 text-body",
  previewLabel: "text-caption text-text-secondary",
  previewValue: "font-medium tabular-nums",
  previewShort: "text-danger-text",
} as const;

export const GERAK_TAG: Record<GerakKind, string> = {
  in: `${TAG} bg-brand-lime text-on-lime`,
  transfer: `${TAG} bg-action-ink text-on-ink`,
  out: `${TAG} bg-bg-muted text-text-strong`,
  sale: `${TAG} bg-bg-muted text-text-strong`,
  refund: `${TAG} bg-bg-muted text-text-strong`,
  waste: `${TAG} bg-danger-bg text-danger-text`,
  opname: `${TAG} bg-warning-bg text-warning-text`,
};
