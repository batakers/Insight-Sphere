/**
 * Shift & kas class tokens (Ritma, SPEC 7 Tahap 2)
 * ================================================
 * The board "Shift & kas" has the same frame as "Pengguna": title and facts,
 * tabs with counts, one filter row, a table card, and a detail panel that
 * becomes a sheet below 1280 px. So the frame comes from `pengguna-ui.ts`, and
 * only what shifts add (money cells, the date pill, the timeline) is here.
 */
import { PENGGUNA } from "./pengguna-ui";

export const SHIFT_KAS = {
  ...PENGGUNA,

  /** "Ada selisih" count: red only while there is a difference (board `.cnt-r`). */
  tabCountBad: "rounded-full bg-danger-bg px-1.5 py-px text-caption font-medium text-danger-text tabular-nums",

  /** Pill around the browser's own date field, so a phone opens its own picker. */
  datePill:
    "flex h-11 min-w-0 max-w-full flex-[1_1_9.5rem] items-center gap-2 rounded-full border border-border-control " +
    "bg-bg-field px-3.5 text-body text-text-primary focus-within:outline-2 focus-within:outline-focus-ring " +
    "hover:bg-bg-muted md:flex-none",
  dateInput: "min-w-0 flex-1 border-0 bg-transparent text-body text-text-primary tabular-nums outline-none",

  table: "w-full border-separate border-spacing-0 text-body",
  tableFull: "min-w-160",
  /** Status sits right after the right-aligned money, so it needs its own gap. */
  statusCell: "pl-5 whitespace-nowrap",
  thMoney: "text-right",
  money: "text-right whitespace-nowrap tabular-nums",
  time: "whitespace-nowrap tabular-nums",
  timeDay: "block text-caption text-text-secondary",
  /** Difference tag (board `.tag`): red for money short or over. */
  differenceTag:
    "inline-block rounded-full bg-danger-bg px-2 py-1 text-caption whitespace-nowrap text-danger-text tabular-nums",
  listEnd: "flex shrink-0 flex-col items-end gap-1 text-body tabular-nums",

  /* ---------- Kas kecil (card under the shifts) ---------- */
  sectionHead: "flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-2 px-2 pb-1",
  sectionTitle: "m-0 text-body font-medium text-text-primary",
  sectionFacts: "m-0 mt-0.5 text-small text-text-secondary tabular-nums",
  sectionEmpty: "m-0 px-2 py-3 text-body text-text-secondary",

  /** One warning line under the header. */
  note: "flex items-start gap-2.5 rounded-2xl bg-warning-bg px-4 py-2.5 text-small leading-snug text-text-primary",
  noteDot: "mt-1.5 size-2 shrink-0 rounded-full bg-warning-text",

  /* ---------- Detail panel ---------- */
  chipBad: "bg-danger-bg text-danger-text",
  timeline: "m-0 flex list-none flex-col p-0",
  step: "relative flex gap-3 pb-3.5 last:pb-0",
  stepLine: "absolute top-4 bottom-0 left-[5px] w-0.5 bg-border-control",
  stepDot: "mt-1 size-3 shrink-0 rounded-full bg-action-ink",
  /** Still running: lime with a charcoal ring (board, last step). */
  stepDotNow: "mt-1 size-3 shrink-0 rounded-full bg-brand-lime ring-2 ring-action-ink",
  stepHead: "flex justify-between gap-2 text-body",
  stepTime: "text-right text-small whitespace-nowrap text-text-secondary tabular-nums",
  stepDetail: "block text-caption text-text-secondary tabular-nums",
  sums: "flex flex-col gap-2 rounded-2xl border border-border-panel bg-bg-panel px-3.5 py-3 text-body",
  sumList: "m-0 flex flex-col gap-1.5",
  sumRow: "flex items-baseline justify-between gap-2",
  sumLabel: "text-text-secondary",
  sumValue: "m-0 whitespace-nowrap tabular-nums",
  sumTotal: "border-t border-border-divider pt-2 font-medium",
  difference: "m-0 font-display text-display-md font-extrabold whitespace-nowrap tabular-nums",
} as const;
