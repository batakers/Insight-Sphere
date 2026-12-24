/**
 * Shift & kas class tokens (Ritma, SPEC 7 Tahap 2)
 * ================================================
 * The board "Shift & kas" has the same frame as "Pengguna": title and facts,
 * tabs with counts, one filter row, a table card, and a detail panel that
 * becomes a sheet below 1280 px. So the frame comes from `pengguna-ui.ts`, and
 * only what shifts add (money cells, kas kecil, the sums) is here.
 */
import { PENGGUNA } from "./pengguna-ui";

export const SHIFT_KAS = {
  ...PENGGUNA,

  /** "Ada selisih" count: red only while there is a difference (board `.cnt-r`). */
  tabCountBad: "rounded-full bg-danger-bg px-1.5 py-px text-caption font-medium text-danger-text tabular-nums",

  tableFull: "min-w-160",
  money: "text-right whitespace-nowrap tabular-nums",
  time: "whitespace-nowrap tabular-nums",
  timeDay: "block text-caption text-text-secondary",
  listEnd: "flex shrink-0 flex-col items-end gap-1 text-body tabular-nums",

  /* ---------- Kas kecil (card under the shifts) ---------- */
  sectionHead: "flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-2 px-2 pb-1",
  sectionTitle: "m-0 text-body font-medium text-text-primary",
  sectionFacts: "m-0 mt-0.5 text-small text-text-secondary tabular-nums",
  sectionEmpty: "m-0 px-2 py-3 text-body text-text-secondary",


  /* ---------- Detail panel ---------- */
  sums: "flex flex-col gap-2 rounded-2xl border border-border-panel bg-bg-panel px-3.5 py-3 text-body",
  sumList: "m-0 flex flex-col gap-1.5",
  sumRow: "flex items-baseline justify-between gap-2",
  sumLabel: "text-text-secondary",
  sumValue: "m-0 whitespace-nowrap tabular-nums",
  sumTotal: "border-t border-border-divider pt-2 font-medium",
  difference: "m-0 font-display text-display-md font-extrabold whitespace-nowrap tabular-nums",
} as const;
