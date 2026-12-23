/** Class tokens of the public receipt page (Ritma, SPEC 4.9). Phone first: buyers open it from a QR code. */
export const STRUK = {
  page: "flex min-h-dvh justify-center bg-bg-muted px-4 pt-6 pb-10",
  paper:
    "flex h-fit w-full max-w-sm flex-col gap-4 rounded-3xl bg-bg-panel px-5 py-6 text-body text-text-primary " +
    "ring-1 ring-inset ring-border-panel",
  header: "flex flex-col gap-0.5",
  store: "m-0 text-center font-display text-title font-extrabold break-words",
  center: "m-0 text-center text-small text-text-strong",
  queue: "m-0 flex items-center justify-center gap-3 rounded-2xl bg-bg-muted px-4 py-3 text-body",
  queueCode: "font-display text-display-md font-extrabold tabular-nums",
  lines: "m-0 flex list-none flex-col gap-2.5 border-t border-border-divider p-0 pt-4",
  lineName: "block font-medium break-words",
  row: "flex items-baseline justify-between gap-3",
  value: "m-0 shrink-0 tabular-nums",
  muted: "m-0 text-small text-text-secondary",
  sums: "m-0 flex flex-col gap-1.5 border-t border-border-divider pt-4",
  total: "flex items-baseline justify-between gap-3 text-title font-medium",
  footer: "flex flex-col items-center gap-2 border-t border-border-divider pt-4 text-center",
  madeWith: "m-0 flex items-center gap-1.5 text-caption text-text-secondary",
  logo: "h-4 w-auto",
  retry:
    "pressable flex min-h-11 items-center rounded-full border border-border-control bg-bg-panel px-5 text-body " +
    "font-medium text-text-primary hover:bg-bg-muted",
} as const;
