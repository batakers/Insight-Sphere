/** Katalog class tokens: the page frame, and the names beside the examples. */
import { PENGGUNA } from "./pengguna-ui";

export const KATALOG = {
  page: PENGGUNA.page,
  nav: "flex flex-wrap gap-2",
  section: "flex scroll-mt-4 flex-col gap-3 border-t border-border-divider pt-6 md:gap-3.5",
  rule: "m-0 mt-1 max-w-[70ch] text-body text-text-secondary",
  code: "font-mono text-caption break-words text-text-secondary",
  row: "flex flex-wrap items-end gap-x-5 gap-y-4",
  grid: "grid grid-cols-1 items-start gap-4 md:grid-cols-2",
  example: "flex min-w-0 flex-col items-start gap-1.5",
  /** An example that takes the whole width, such as a table. */
  wide: "flex min-w-0 flex-col gap-1.5",
  swatches: "grid grid-cols-2 gap-3 md:grid-cols-3",
  swatch: "flex h-14 items-center rounded-2xl border border-border-panel px-4 text-body font-medium",
} as const;
