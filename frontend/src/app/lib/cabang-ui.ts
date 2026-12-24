/** Styles of the Cabang page (board "Cabang"): the Pengguna page's look, plus what only this page has. */
import { PENGGUNA } from "@/app/lib/pengguna-ui";

export const CABANG = {
  ...PENGGUNA,
  address: "mt-0.5 block max-w-72 truncate text-caption text-text-secondary",
  code: "font-mono text-mono",
  nowrap: "whitespace-nowrap tabular-nums",
  pair: "grid grid-cols-2 gap-2.5",
  staffRow: "flex items-center justify-between gap-3 rounded-2xl border border-border-panel py-1.5 pr-1.5 pl-3.5 text-body",
  section: "flex flex-col gap-2.5 border-t border-border-divider pt-4",
  sectionTitle: "m-0 text-body font-medium",
} as const;
