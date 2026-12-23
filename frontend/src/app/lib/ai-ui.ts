/**
 * Penjelasan AI class tokens (Ritma, board "Penjelasan AI")
 * =========================================================
 * The frame of Saran restok (list card, weekly bars, right panel or sheet).
 * Only the demo label, the change, and the factor rows are added here.
 */
import { GERAK } from "./pergerakan-ui";
import { RESTOK } from "./restok-ui";

const CHANGE = "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-caption whitespace-nowrap tabular-nums";

export const AI = {
  ...RESTOK,
  segment: GERAK.segment,
  segmentButton: GERAK.segmentButton,
  segmentActive: GERAK.segmentActive,
  /** Always in view: the numbers are not the shop's own. */
  demo: "inline-block rounded-full bg-warning-bg px-3 py-1.5 text-caption text-warning-text",
  about: "m-0 rounded-2xl border border-border-panel px-4 py-3 text-body leading-normal text-text-secondary",
  aboutLink: "text-text-primary underline underline-offset-3",
  headEnd: "flex flex-wrap items-center gap-2",
  /** Up or down is neither good nor bad here, so only the arrow and the sign differ. */
  change: {
    up: `${CHANGE} bg-brand-lime text-on-lime`,
    down: `${CHANGE} bg-bg-muted text-text-strong`,
    flat: `${CHANGE} text-text-secondary`,
  },
  chips: "mt-1.5 mb-0 flex flex-wrap items-center gap-1.5",
  /** One column per window, the forecast last. */
  windows: "m-0 grid list-none auto-cols-fr grid-flow-col items-end gap-3 p-0",
  barForecast: "w-full rounded-t-md bg-brand-lime",
  drivers: "m-0 flex list-none flex-col p-0",
  driver: "flex min-h-11 items-center justify-between gap-3 border-b border-border-divider py-2 text-body last:border-b-0",
  /* ---------- MLOps ---------- */
  cards: "m-0 grid list-none grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-3 p-0",
  accuracyCard: "min-w-0 rounded-3xl border border-border-panel bg-bg-panel p-4.5",
  accuracyValue: "m-0 mt-1 text-number-kpi font-medium tabular-nums",
  verdict: {
    better: `${CHANGE} bg-brand-lime text-on-lime`,
    worse: `${CHANGE} bg-warning-bg text-warning-text`,
    same: `${CHANGE} bg-bg-muted text-text-strong`,
  },
  runStatus: {
    ok: `${CHANGE} bg-bg-muted text-text-strong`,
    failed: `${CHANGE} bg-danger-bg text-danger-text`,
  },
  effect: "shrink-0 font-medium tabular-nums",
} as const;
