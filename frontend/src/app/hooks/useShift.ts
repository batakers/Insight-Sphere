"use client";

import { useCallback, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "@/app/lib/api";
import {
  checkShift,
  closeShift,
  countShift,
  fetchCurrentShift,
  openShift,
  recordPettyCash,
  type CashSessionResponse,
  type PettyCashRequest,
  type PettyCashResponse,
} from "@/app/lib/finance-client";
import { classifyShiftError, type ShiftFailure } from "@/app/lib/shift-cash";

/** Semua data shift dan kas kecil; satu perubahan memuat ulang semuanya. */
export const SHIFT_KEY = ["shift"] as const;

const currentKey = (userId: string | null) => [...SHIFT_KEY, "current", userId] as const;

export interface CurrentShiftState {
  /** null kalau server menjawab tidak ada shift; undefined selama belum tahu. */
  shift: CashSessionResponse | null | undefined;
  isError: boolean;
  isFetching: boolean;
  refresh: () => Promise<unknown>;
}

/** Shift terbuka milik user yang login. */
export function useCurrentShift(userId: string | null): CurrentShiftState {
  const query = useQuery({
    queryKey: currentKey(userId),
    queryFn: fetchCurrentShift,
    enabled: userId != null,
    staleTime: 30_000,
    refetchOnWindowFocus: true,
  });
  return { shift: query.data, isError: query.isError, isFetching: query.isFetching, refresh: query.refetch };
}

export type ShiftAnswer<T> = { ok: true; data: T } | { ok: false; failure: ShiftFailure };

export interface ShiftActions {
  open: (storeNbr: number, openingBalance: number) => Promise<ShiftAnswer<CashSessionResponse>>;
  count: (sessionId: string, counted: number) => Promise<ShiftAnswer<CashSessionResponse>>;
  close: (sessionId: string, note: string | null) => Promise<ShiftAnswer<CashSessionResponse>>;
  check: (sessionId: string) => Promise<ShiftAnswer<CashSessionResponse>>;
  recordPetty: (payload: PettyCashRequest) => Promise<ShiftAnswer<PettyCashResponse>>;
}

/**
 * Perubahan shift dan kas kecil. Jawaban baru kembali setelah server menjawab,
 * dan setelah ditolak pun daftarnya dimuat ulang, karena berarti yang di layar
 * sudah lama.
 */
export function useShiftActions(userId: string | null): ShiftActions {
  const queryClient = useQueryClient();

  const run = useCallback(
    async <T,>(request: () => Promise<T>, onSuccess?: (data: T) => void): Promise<ShiftAnswer<T>> => {
      let answer: ShiftAnswer<T>;
      try {
        answer = { ok: true, data: await request() };
        onSuccess?.(answer.data);
      } catch (error) {
        const failure =
          error instanceof ApiError ? classifyShiftError(error.status, error.raw) : classifyShiftError(0, null);
        answer = { ok: false, failure };
      }
      void queryClient.invalidateQueries({ queryKey: SHIFT_KEY });
      void queryClient.invalidateQueries({ queryKey: ["finance", "cash-sessions"] });
      return answer;
    },
    [queryClient],
  );

  return useMemo(() => {
    // Kasir langsung memakai jawaban ini, tanpa menunggu muat ulang.
    const update = (next: CashSessionResponse) =>
      queryClient.setQueryData<CashSessionResponse | null>(currentKey(userId), (old) => {
        if (old?.id !== next.id) return old;
        return next.status === "open" ? next : null;
      });
    return {
      open: (storeNbr, openingBalance) =>
        run(
          () => openShift(storeNbr, openingBalance),
          (opened) => queryClient.setQueryData(currentKey(userId), opened),
        ),
      count: (sessionId, counted) => run(() => countShift(sessionId, counted), update),
      close: (sessionId, note) => run(() => closeShift(sessionId, note), update),
      check: (sessionId) => run(() => checkShift(sessionId)),
      recordPetty: (payload) => run(() => recordPettyCash(payload)),
    };
  }, [queryClient, run, userId]);
}
