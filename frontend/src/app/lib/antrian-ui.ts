/**
 * Antrian class tokens (Ritma board "Antrian", SPEC 4.8)
 * ======================================================
 * The frame, tabs, and panel of Layanan with the timeline of Shift & kas. Only
 * the columns and the cards are added here.
 */
import { LAYANAN } from "./layanan-ui";
import { RIWAYAT } from "./riwayat-ui";
import { SHIFT_KAS } from "./shift-kas-ui";

const TAG = "rounded-full px-2 py-0.5 text-caption whitespace-nowrap";

export const ANTRIAN = {
  ...LAYANAN,
  timeline: SHIFT_KAS.timeline,
  step: SHIFT_KAS.step,
  stepLine: SHIFT_KAS.stepLine,
  stepDot: SHIFT_KAS.stepDot,
  stepDotNow: SHIFT_KAS.stepDotNow,
  stepHead: SHIFT_KAS.stepHead,
  stepTime: SHIFT_KAS.stepTime,
  stepDetail: SHIFT_KAS.stepDetail,
  sums: RIWAYAT.sums,
  sumRow: RIWAYAT.sumRow,
  sumLabel: RIWAYAT.sumLabel,
  sumValue: RIWAYAT.sumValue,
  total: RIWAYAT.total,

  /** Under each other on phones; side by side from 768 px. */
  columns: "grid grid-cols-1 items-start gap-3 md:auto-cols-fr md:grid-flow-col md:grid-cols-none",
  column: "flex min-w-0 flex-col gap-2 rounded-3xl bg-bg-muted p-2.5",
  columnHead: "m-0 flex items-center gap-2 px-1.5 pt-1 text-body font-medium",
  columnCount: "font-normal text-text-secondary tabular-nums",
  columnEmpty: "m-0 px-1.5 pb-2 text-small text-text-secondary",
  cards: "m-0 flex list-none flex-col gap-2 p-0",
  order:
    "pressable flex w-full flex-col gap-1 rounded-2xl bg-bg-panel p-3.5 text-left ring-1 ring-inset ring-border-panel " +
    "outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring",
  orderSelected: "ring-2 ring-action-ink",
  orderLate: "ring-danger-text",
  orderHead: "flex items-center justify-between gap-2",
  code: "font-display text-title font-extrabold tabular-nums",
  codeLarge: "font-display text-display-md font-extrabold tabular-nums",
  jobs: "text-body break-words",
  customer: "text-body text-text-strong break-words",
  times: "text-caption text-text-secondary tabular-nums",
  message: "text-caption text-text-secondary",
  messageFailed: "text-caption font-medium text-danger-text",
  tagLate: `${TAG} bg-danger-bg text-danger-text`,
  tagForgotten: `${TAG} bg-warning-bg text-warning-text`,
  tagPlain: `${TAG} bg-bg-muted text-text-strong`,
  tags: "flex flex-wrap items-center gap-1.5",
  jobList: "m-0 flex list-none flex-col gap-1.5 p-0 text-body",
} as const;
