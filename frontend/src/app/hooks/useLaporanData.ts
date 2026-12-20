"use client";

import { useEffect, useReducer, useRef, useState } from "react";
import { ApiError } from "@/app/lib/api";
import {
  errorKind,
  initialLaporanLoad,
  laporanLoadReducer,
  type LaporanErrorKind,
} from "@/app/lib/laporan-view";
import {
  fetchSalesOverview,
  type ReportPeriod,
  type SalesOverviewResponse,
} from "@/app/lib/reporting-client";

/** Longer than this and the page says the request took too long (not "no connection"). */
export const LAPORAN_TIMEOUT_MS = 30_000;

export interface LaporanData {
  /** Last snapshot that loaded. Kept while a new period loads (stale) or a refresh fails. */
  data: SalesOverviewResponse | null;
  loading: boolean;
  /** Failure of the latest request only. */
  error: LaporanErrorKind | null;
  retry: () => void;
}

/**
 * Data for the Laporan page (R7): one `GET /reporting/sales-overview` call.
 * Every number on the page (KPI cards, bars, branches, payment mix, top
 * sellers) comes from that one snapshot, counted up to the server's own "now"
 * (`as_of` in the answer); the page sends no `as_of`.
 *
 * State moves through `laporanLoadReducer` (tested in tests/ui/laporan-view):
 * each request gets a token, an answer to an older token is ignored, success
 * clears the error, and starting a request clears it too. A superseded request
 * is aborted. The hook keeps its own timer, because a request with an abort
 * signal no longer gets ofetch's timeout, and a timeout gets its own message.
 *
 * `storeNbr` is the admin/owner branch filter. Branch roles pass `undefined`;
 * the backend then uses the branch in their token.
 */
export function useLaporanData(period: ReportPeriod, storeNbr: number | undefined): LaporanData {
  const [state, dispatch] = useReducer(laporanLoadReducer, initialLaporanLoad);
  const [attempt, setAttempt] = useState(0);
  const counter = useRef(0);

  useEffect(() => {
    counter.current += 1;
    const token = counter.current;
    const controller = new AbortController();
    let timedOut = false;
    const timer = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, LAPORAN_TIMEOUT_MS);

    dispatch({ type: "start", token });
    fetchSalesOverview({ period, store_nbr: storeNbr }, { signal: controller.signal })
      .then((data) => dispatch({ type: "success", token, data }))
      .catch((error: unknown) => {
        if (controller.signal.aborted && !timedOut) return; // superseded or unmounted
        const status = error instanceof ApiError ? error.status : undefined;
        dispatch({ type: "failure", token, kind: errorKind({ timedOut, status }) });
      })
      .finally(() => window.clearTimeout(timer));

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [period, storeNbr, attempt]);

  return {
    data: state.data,
    loading: state.loading,
    error: state.error,
    retry: () => setAttempt((value) => value + 1),
  };
}
