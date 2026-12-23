/** Aturan tampilan MLOps (SPEC 4.7). Semua angkanya dari server. */
import type { HorizonAccuracy } from "./ai-client";
import type { BatchRun } from "./mlops-client";

export const RUN_TABS = ["all", "ok", "failed"] as const;
export type RunTab = (typeof RUN_TABS)[number];
type Lang = "ID" | "EN";

/** Batch jalan setiap 24 jam; GitHub bisa terlambat beberapa jam. */
const LATE_MS = 30 * 3_600_000;
/** Selisih WAPE yang masih disebut sama. */
const SAME = 0.005;

const locale = (lang: Lang) => (lang === "ID" ? "id-ID" : "en-GB");

export function runCounts(runs: readonly BatchRun[]): Record<RunTab, number> {
  const failed = runs.filter((run) => run.error !== null).length;
  return { all: runs.length, ok: runs.length - failed, failed };
}

export const filterRuns = (runs: readonly BatchRun[], tab: RunTab) =>
  runs.filter((run) => tab === "all" || (tab === "failed") === (run.error !== null));

/** Tanggal dan jam WIB. */
export function runMoment(iso: string, lang: Lang): { day: string; time: string } {
  const format = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale(lang), { ...options, timeZone: "Asia/Jakarta" }).format(new Date(iso));
  return {
    day: format({ weekday: "short", day: "numeric", month: "short" }),
    time: format({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" }),
  };
}

export const runSeconds = (run: BatchRun) =>
  Math.round((Date.parse(run.finished_at) - Date.parse(run.started_at)) / 1000);

/** Batch malam terakhir tidak berhasil atau tidak jalan. */
export function isLate(runs: readonly BatchRun[], now: number): boolean {
  if (runs.length === 0) return false;
  const good = runs.find((run) => run.error === null);
  return !good || now - Date.parse(good.started_at) > LATE_MS;
}

export function verdictOf({ wape, usual_wape }: Pick<HorizonAccuracy, "wape" | "usual_wape">): "better" | "worse" | "same" {
  if (Math.abs(wape - usual_wape) < SAME) return "same";
  return wape < usual_wape ? "better" : "worse";
}

/** "favorita-2026-04-18" → "18 Apr 2026". */
export function trainedOn(version: string | null, lang: Lang): string | null {
  const day = version?.match(/\d{4}-\d{2}-\d{2}$/)?.[0];
  return day ? formatDay(day, lang) : null;
}

export const formatDay = (day: string, lang: Lang) =>
  new Intl.DateTimeFormat(locale(lang), { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(
    new Date(`${day}T00:00:00Z`),
  );
