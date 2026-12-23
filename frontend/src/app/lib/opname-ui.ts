/**
 * Stock opname class tokens (Ritma, SPEC 4.6, Tahap 3)
 * ====================================================
 * Same frame as Pergerakan stok. Only the count rows, the bar that stays at the
 * bottom while counting, and the difference rows are added here.
 */
import { GERAK } from "./pergerakan-ui";

const FOCUS = "outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";

export const OPNAME = {
  ...GERAK,

  /** One column: a wider row would pull the number away from its item. */
  column: "flex w-full max-w-3xl min-w-0 flex-col gap-3 md:gap-3.5",
  setup: "flex max-w-md flex-col gap-3.5 p-2 md:p-3",
  help: "m-0 text-small leading-snug text-text-secondary",
  message: "m-0 rounded-2xl bg-bg-muted px-4 py-2.5",

  rows: "m-0 flex list-none flex-col p-0",
  row: "flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border-divider px-2 py-2 last:border-b-0",
  rowText: "min-w-0 flex-1 text-body leading-tight break-words",
  recount: "mt-1 inline-block rounded-xl bg-warning-bg px-2 py-1 text-caption text-warning-text",
  countInput:
    "block h-11 w-24 shrink-0 rounded-xl border border-border-input bg-bg-field px-3 text-right text-body-lg font-medium " +
    "text-text-primary tabular-nums aria-invalid:border-danger-text " +
    FOCUS,
  unit: "w-11 shrink-0 truncate text-small text-text-secondary",
  rowError: "m-0 w-full text-right text-caption text-danger-text",
  empty: "m-0 px-2 py-4 text-body text-text-secondary",

  /** A button that is the label of a hidden file field: the field gets the focus, the label shows it. */
  filePicker:
    "cursor-pointer has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus-ring",

  /** Stays in reach while a long sheet scrolls; the negative offset eats the page's own bottom padding (Layout). */
  bar:
    "sticky -bottom-6 z-10 flex flex-wrap items-center gap-2 rounded-3xl border border-border-panel bg-bg-panel px-4 py-3 " +
    "lg:-bottom-10 [&>button]:flex-1 md:[&>button]:flex-none",
  progress: "mr-auto w-full text-body font-medium tabular-nums md:w-auto",
  reviewFacts: "m-0 flex flex-col gap-1 px-2 text-small text-text-secondary tabular-nums",
} as const;
