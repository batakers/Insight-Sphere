"use client";

import { useCallback, useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { fetchUsers } from "@/app/lib/auth-client";
import { fetchBranches } from "@/app/lib/branch-client";
import { fetchCashSessionsSince, type CashSessionResponse } from "@/app/lib/finance-client";
import { PENGGUNA_RULES } from "@/app/lib/pengguna-view";
import { SHIFT_RULES, todayWib, windowStartMs, type ShiftBranch, type ShiftUser } from "@/app/lib/shift-kas-view";
import { PENGGUNA_BRANCHES_KEY, PENGGUNA_USERS_KEY } from "./usePenggunaData";

const MINUTE_MS = 60_000;

/** Today in WIB; moves on by itself when the page stays open past midnight. */
export function useTodayWib(): string {
  const [today, setToday] = useState(() => todayWib(Date.now()));
  useEffect(() => {
    const timer = setInterval(() => setToday(todayWib(Date.now())), MINUTE_MS);
    return () => clearInterval(timer);
  }, []);
  return today;
}

export interface ShiftKasDataState {
  /** null until the shifts of this day arrived and the names were tried once. */
  sessions: CashSessionResponse[] | null;
  /** Empty while unknown: rows then say that the name is missing. */
  users: ShiftUser[];
  branches: ShiftBranch[];
  /** The page limit was reached before the window ended: old shifts may be missing. */
  truncated: boolean;
  isLoading: boolean;
  /** The latest attempt of a list failed. Old rows stay on screen. */
  isError: boolean;
  /** When the shifts on screen arrived (device clock, ms). */
  updatedAt: number | null;
  /** "Coba lagi" is running. */
  isRetrying: boolean;
  retry: () => void;
}

const NO_USERS: ShiftUser[] = [];
const NO_BRANCHES: ShiftBranch[] = [];

/**
 * Live data for Shift & kas on one WIB day: the shifts that started up to
 * `SHIFT_RULES.lookbackDays` earlier (the API has no date filter), plus the
 * account and branch lists for the names. Those two share their cache with the
 * Pengguna page. Today refreshes every minute, a past day does not.
 */
export function useShiftKasData(day: string, today: string, enabled: boolean): ShiftKasDataState {
  const [isRetrying, setIsRetrying] = useState(false);

  const sessions = useQuery({
    queryKey: ["shift-kas", "sessions", day],
    queryFn: () => fetchCashSessionsSince(windowStartMs(day), { maxPages: SHIFT_RULES.maxPages }),
    enabled,
    staleTime: 30_000,
    refetchInterval: day === today ? MINUTE_MS : false,
    refetchOnWindowFocus: true,
  });
  const users = useQuery({
    queryKey: PENGGUNA_USERS_KEY,
    queryFn: () => fetchUsers({ limit: PENGGUNA_RULES.fetchLimit }),
    enabled,
    staleTime: 5 * MINUTE_MS,
  });
  const branches = useQuery({
    queryKey: PENGGUNA_BRANCHES_KEY,
    queryFn: () => fetchBranches({ status: "all", limit: 200 }),
    enabled,
    staleTime: 5 * MINUTE_MS,
  });

  const { refetch: refetchSessions } = sessions;
  const { refetch: refetchUsers } = users;
  const { refetch: refetchBranches } = branches;
  const retry = useCallback(() => {
    setIsRetrying(true);
    void Promise.all([refetchSessions(), refetchUsers(), refetchBranches()]).finally(() => setIsRetrying(false));
  }, [refetchBranches, refetchSessions, refetchUsers]);

  // Without the names every row would first read "unknown cashier".
  const isLoading = enabled && (sessions.isPending || users.isPending || branches.isPending);

  return {
    sessions: isLoading ? null : (sessions.data?.items ?? null),
    users: users.data ?? NO_USERS,
    branches: branches.data ?? NO_BRANCHES,
    truncated: sessions.data?.truncated ?? false,
    isLoading,
    isError: enabled && (sessions.isError || users.isError || branches.isError),
    updatedAt: sessions.data !== undefined && sessions.dataUpdatedAt > 0 ? sessions.dataUpdatedAt : null,
    isRetrying,
    retry,
  };
}
