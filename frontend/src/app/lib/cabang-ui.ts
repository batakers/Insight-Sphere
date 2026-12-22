/** Styles of the Cabang page (board "Cabang"): the Pengguna page's look, plus what only this page has. */
import { PENGGUNA } from "@/app/lib/pengguna-ui";

export const CABANG = {
  ...PENGGUNA,
  // Wide enough for "Cari nama, kode, atau alamat".
  search: PENGGUNA.search.replace("md:max-w-60 md:flex-[0_1_13rem]", "md:max-w-80 md:flex-[0_1_18rem]"),
  number: "w-12 text-text-secondary tabular-nums",
  address: "mt-0.5 block max-w-72 truncate text-caption text-text-secondary",
  code: "font-mono text-mono",
  nowrap: "whitespace-nowrap tabular-nums",
  lockedNumber: "flex min-h-11 items-center gap-2 rounded-xl bg-bg-readonly px-3.5 text-body text-text-strong tabular-nums",
  pair: "grid grid-cols-2 gap-2.5",
  textarea:
    "block min-h-19 w-full resize-y rounded-xl border border-border-input bg-bg-field px-3.5 py-2.5 text-body " +
    "text-text-primary placeholder:text-text-secondary aria-invalid:border-danger-text outline-none " +
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring",
  staffRow: "flex items-center justify-between gap-3 rounded-2xl border border-border-panel py-1.5 pr-1.5 pl-3.5 text-body",
  staffLink:
    "pressable inline-flex min-h-11 items-center rounded-full px-3.5 text-small font-medium text-text-primary underline " +
    "underline-offset-4 hover:bg-bg-muted outline-none focus-visible:outline-2 focus-visible:outline-focus-ring",
  section: "flex flex-col gap-2.5 border-t border-border-divider pt-4",
  sectionTitle: "m-0 text-body font-medium",
  history: "m-0 flex list-none flex-col gap-3 p-0",
  historyItem: "flex gap-2.5 text-small",
  historyDot: "mt-1.5 size-2 shrink-0 rounded-full bg-action-ink",
  historyMeta: "mt-0.5 block text-caption text-text-secondary",
} as const;
