"use client";

import { useCallback, useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { fetchBranches } from "@/app/lib/branch-client";
import {
  fetchPettyCash,
  fetchPettyCashOfDay,
  fetchShiftsOfDay,
  type CashSessionResponse,
  type PettyCashResponse,
} from "@/app/lib/finance-client";
import { todayWib, type ShiftBranch } from "@/app/lib/shift-kas-view";
import { PENGGUNA_BRANCHES_KEY } from "./usePenggunaData";
import { SHIFT_KEY } from "./useShift";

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
  /** null until the shifts of this day arrived. */
  sessions: CashSessionResponse[] | null;
  /** null until the petty cash of this day arrived. */
  petty: PettyCashResponse[] | null;
  /** Only the choices of the Cabang filter; every shift brings its own branch name. */
  branches: ShiftBranch[];
  /** The page limit was reached: shifts or petty cash may be missing. */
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

interface ShiftKasDataInput {
  userId: string | null;
  day: string;
  today: string;
  enabled: boolean;
  /** Admin and owner; a cashier only gets their own shifts, so there is nothing to choose. */
  allBranches: boolean;
}

const NO_BRANCHES: ShiftBranch[] = [];

/**
 * Live data for Shift & kas on one WIB day: its shifts and its petty cash. The
 * server decides whose shifts these are. Today refreshes every minute, a past
 * day does not. Opening, counting, or closing a shift reloads both.
 */
export function useShiftKasData({ userId, day, today, enabled, allBranches }: ShiftKasDataInput): ShiftKasDataState {
  const [isRetrying, setIsRetrying] = useState(false);
  const live = {
    enabled,
    staleTime: 30_000,
    refetchInterval: day === today ? MINUTE_MS : (false as const),
    refetchOnWindowFocus: true,
  };

  const sessions = useQuery({
    queryKey: [...SHIFT_KEY, "list", userId, day],
    queryFn: () => fetchShiftsOfDay(day),
    ...live,
  });
  const petty = useQuery({
    queryKey: [...SHIFT_KEY, "petty", userId, day],
    queryFn: () => fetchPettyCashOfDay(day),
    ...live,
  });
  const branches = useQuery({
    queryKey: PENGGUNA_BRANCHES_KEY,
    queryFn: () => fetchBranches({ status: "all", limit: 200 }),
    enabled: enabled && allBranches,
    staleTime: 5 * MINUTE_MS,
  });

  const { refetch: refetchSessions } = sessions;
  const { refetch: refetchPetty } = petty;
  const retry = useCallback(() => {
    setIsRetrying(true);
    void Promise.all([refetchSessions(), refetchPetty()]).finally(() => setIsRetrying(false));
  }, [refetchPetty, refetchSessions]);

  return {
    sessions: sessions.data?.items ?? null,
    petty: petty.data?.items ?? null,
    branches: branches.data ?? NO_BRANCHES,
    truncated: Boolean(sessions.data?.truncated || petty.data?.truncated),
    isLoading: enabled && sessions.isPending,
    isError: enabled && (sessions.isError || petty.isError),
    updatedAt: sessions.data !== undefined && sessions.dataUpdatedAt > 0 ? sessions.dataUpdatedAt : null,
    isRetrying,
    retry,
  };
}

/** Petty cash of the shift in the panel, also what was recorded on another day. */
export function useShiftPetty(userId: string | null, sessionId: string | null): PettyCashResponse[] | null {
  const query = useQuery({
    queryKey: [...SHIFT_KEY, "petty-of", userId, sessionId],
    queryFn: () => fetchPettyCash({ cash_session_id: sessionId ?? "", limit: 500 }),
    enabled: sessionId != null,
    staleTime: 30_000,
  });
  return sessionId == null ? null : (query.data?.items ?? null);
}
