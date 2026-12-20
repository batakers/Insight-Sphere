"use client";

import { useEffect, useState } from "react";
import { ApiError } from "@/app/lib/api";
import {
  createLatestGate,
  periodWindows,
  summaryRequest,
  wibNow,
} from "@/app/lib/laporan-view";
import {
  fetchSalesOverview,
  type ReportPeriod,
  type SalesOverviewResponse,
} from "@/app/lib/reporting-client";
import {
  fetchTransactionSummary,
  type TransactionSummaryResponse,
} from "@/app/services/transactionService";

export interface LaporanPayload {
  overview: SalesOverviewResponse;
  summary: TransactionSummaryResponse;
}

export type LaporanError = "offline" | "server";

export interface LaporanData {
  /** Last numbers that loaded. Kept while a new period loads (stale) or a refresh fails. */
  data: LaporanPayload | null;
  loading: boolean;
  error: LaporanError | null;
  retry: () => void;
}

/**
 * Data for the Laporan page (R7): `GET /reporting/sales-overview` (KPI cards,
 * branches, top sellers) and `GET /transactions/summary` (daily omzet,
 * payment mix) for the same period, requested together with one shared "now"
 * (WIB) so both answers cover the same window.
 *
 * State only changes when a response arrives, and only the latest request may
 * change it (`createLatestGate`): an older answer that arrives late is
 * ignored. `loading` and `error` are derived from which request the stored
 * result belongs to, so switching period keeps the old numbers on screen.
 *
 * `storeNbr` is the admin/owner branch filter. Branch roles pass `undefined`;
 * the backend then uses the branch in their token.
 */
export function useLaporanData(period: ReportPeriod, storeNbr: number | undefined): LaporanData {
  const [gate] = useState(createLatestGate);
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<{ key: string; payload: LaporanPayload } | null>(null);
  const [failed, setFailed] = useState<{ key: string; kind: LaporanError } | null>(null);
  const key = `${period}|${storeNbr ?? "all"}|${attempt}`;

  useEffect(() => {
    const token = gate.next();
    const now = new Date();
    const windows = periodWindows(period, now);

    Promise.all([
      fetchSalesOverview({ period, store_nbr: storeNbr, as_of: wibNow(now).iso }),
      fetchTransactionSummary({ ...summaryRequest(period, windows), store_nbr: storeNbr }),
    ])
      .then(([overview, summary]) => {
        if (!gate.isLatest(token)) return;
        setLoaded({ key, payload: { overview, summary } });
      })
      .catch((error: unknown) => {
        if (!gate.isLatest(token)) return;
        setFailed({ key, kind: error instanceof ApiError ? "server" : "offline" });
      });
  }, [gate, key, period, storeNbr]);

  return {
    data: loaded?.payload ?? null,
    loading: loaded?.key !== key && failed?.key !== key,
    error: failed?.key === key ? failed.kind : null,
    retry: () => setAttempt((value) => value + 1),
  };
}
