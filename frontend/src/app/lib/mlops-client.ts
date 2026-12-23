/** Batch malam model demo dan akurasinya (`/api/analytics/batches`, SPEC 4.7). Admin saja. */
import { api } from "@/app/lib/api";
import type { HorizonAccuracy } from "@/app/lib/ai-client";

export interface BatchRun {
  id: string;
  started_at: string;
  finished_at: string;
  trigger: "schedule" | "manual";
  /** Null when it went well. */
  error: string | null;
  /** The log in GitHub Actions. */
  log_url: string | null;
  /** "favorita-2026-04-18": the day the model was trained. */
  model_version: string | null;
  /** The day of the Favorita data that was replayed. */
  replayed_day: string | null;
  forecasts: number;
  branches: number;
}

export interface BatchList {
  /** Newest first. */
  runs: BatchRun[];
  /** From the last run that went well. */
  accuracy: HorizonAccuracy[];
  /** Months of the shop's own sales; null in the demo. */
  shop_months: number | null;
}

export const fetchBatches = () => api<BatchList>("/api/analytics/batches");
