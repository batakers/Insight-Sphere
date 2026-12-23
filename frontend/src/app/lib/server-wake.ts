/** Server demo tertidur kalau sepi, dan butuh sekitar satu menit untuk bangun (SPEC 4.14). */
export type ServerState = "checking" | "ready" | "waking" | "down";

export const WAKING_AFTER_MS = 2_500;
export const DOWN_AFTER_MS = 120_000;
export const RETRY_EVERY_MS = 4_000;

export function serverState({ answered, waitedMs }: { answered: boolean; waitedMs: number }): ServerState {
  if (answered) return "ready";
  if (waitedMs >= DOWN_AFTER_MS) return "down";
  return waitedMs >= WAKING_AFTER_MS ? "waking" : "checking";
}
