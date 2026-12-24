/**
 * Penjelasan AI class tokens (Ritma, board "Penjelasan AI")
 * =========================================================
 * The frame of Saran restok (right panel or sheet). Only the note about the
 * demo model and the factor rows are added here.
 */
import { RESTOK } from "./restok-ui";

export const AI = {
  ...RESTOK,
  about: "m-0 rounded-2xl border border-border-panel px-4 py-3 text-body leading-normal text-text-secondary",
  /* Holds the place of the accuracy sentence while it loads. */
  aboutPending: "appear-late rounded-xl bg-bg-muted box-decoration-clone text-transparent select-none",
  aboutLink: "text-text-primary underline underline-offset-3",
  headEnd: "flex flex-wrap items-center gap-2",
  chips: "mt-1.5 mb-0 flex flex-wrap items-center gap-1.5",
  drivers: "m-0 flex list-none flex-col p-0",
  driver: "flex min-h-11 items-center justify-between gap-3 border-b border-border-divider py-2 text-body last:border-b-0",
  /* ---------- MLOps ---------- */
  cards: "m-0 grid list-none grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-3 p-0",
  accuracyValue: "m-0 mt-1 text-number-kpi font-medium tabular-nums",
  effect: "shrink-0 font-medium tabular-nums",
} as const;
