"use client";

import { useCallback, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { PENGGUNA_BRANCHES_KEY } from "@/app/hooks/usePenggunaData";
import { describeAuthError } from "@/app/lib/auth-client";
import {
  createBranch,
  deactivateBranch,
  fetchBranches,
  fetchBranchHistory,
  fetchMlStores,
  updateBranch,
  type BranchCreateRequest,
  type BranchHistoryItem,
  type BranchListItem,
  type BranchResponse,
  type BranchUpdateRequest,
  type MlStoreItem,
} from "@/app/lib/branch-client";
import { classifyBranchError, sortBranches, type CabangErrorCode } from "@/app/lib/cabang-view";

const CABANG_LIST_KEY = ["cabang", "list"] as const;
const CABANG_HISTORY_KEY = ["cabang", "history"] as const;
/** The API gives at most 200 branches per request; a store has a handful. */
const FETCH_LIMIT = 200;

export interface CabangDataState {
  /** By number; null until the server answered once. */
  rows: BranchListItem[] | null;
  isLoading: boolean;
  /** The latest attempt failed. Old rows stay on screen. */
  isError: boolean;
  /** When the rows on screen arrived (device clock, ms). */
  updatedAt: number | null;
  /** "Coba lagi" is running. */
  isRetrying: boolean;
  retry: () => void;
}

/** Every branch, active or not, with its number of active staff. */
export function useCabangData(enabled: boolean): CabangDataState {
  const [isRetrying, setIsRetrying] = useState(false);
  const list = useQuery({
    queryKey: CABANG_LIST_KEY,
    queryFn: () => fetchBranches({ status: "all", limit: FETCH_LIMIT }),
    enabled,
    staleTime: 30_000,
    refetchOnWindowFocus: true,
  });
  const { data, refetch } = list;
  const rows = useMemo(() => (data ? sortBranches(data) : null), [data]);
  const retry = useCallback(() => {
    setIsRetrying(true);
    void refetch().finally(() => setIsRetrying(false));
  }, [refetch]);
  return {
    rows,
    isLoading: enabled && list.isPending,
    isError: enabled && list.isError,
    updatedAt: data ? list.dataUpdatedAt : null,
    isRetrying,
    retry,
  };
}

export interface Loaded<T> {
  /** null until the server answered. */
  data: T | null;
  isError: boolean;
  retry: () => void;
}

/** Stores of the AI training data, for the "Acuan AI" choice. They change only with a new dataset. */
export function useMlStores(): Loaded<MlStoreItem[]> {
  const query = useQuery({ queryKey: ["cabang", "ml-stores"], queryFn: fetchMlStores, staleTime: 60 * 60_000 });
  return { data: query.data ?? null, isError: query.isError, retry: () => void query.refetch() };
}

export function useBranchHistory(branchId: string): Loaded<BranchHistoryItem[]> {
  const query = useQuery({
    queryKey: [...CABANG_HISTORY_KEY, branchId],
    queryFn: () => fetchBranchHistory(branchId),
    staleTime: 30_000,
  });
  return { data: query.data ?? null, isError: query.isError, retry: () => void query.refetch() };
}

export type CabangResult = { ok: true; data: BranchResponse } | { ok: false; error: CabangErrorCode };

export interface CabangActions {
  create: (request: BranchCreateRequest) => Promise<CabangResult>;
  update: (branchId: string, changes: BranchUpdateRequest) => Promise<CabangResult>;
  deactivate: (branchId: string) => Promise<CabangResult>;
  reactivate: (branchId: string) => Promise<CabangResult>;
}

/**
 * A result comes back only after the server answered and the list was read
 * again. Every other list of branches (sidebar, Pengguna, Beranda) is marked
 * old too, also after a refusal: that means the screen was behind.
 */
export function useCabangActions(): CabangActions {
  const queryClient = useQueryClient();
  return useMemo<CabangActions>(() => {
    const reload = async () => {
      for (const queryKey of [CABANG_HISTORY_KEY, ["branches"], PENGGUNA_BRANCHES_KEY, ["dashboard"], ["inventory"]]) {
        void queryClient.invalidateQueries({ queryKey });
      }
      await queryClient.invalidateQueries({ queryKey: CABANG_LIST_KEY });
    };
    const run = async (call: () => Promise<BranchResponse>): Promise<CabangResult> => {
      try {
        const data = await call();
        await reload();
        return { ok: true, data };
      } catch (error) {
        void reload();
        return { ok: false, error: classifyBranchError(describeAuthError(error)) };
      }
    };
    return {
      create: (request) => run(() => createBranch(request)),
      update: (branchId, changes) => run(() => updateBranch(branchId, changes)),
      deactivate: (branchId) => run(() => deactivateBranch(branchId)),
      reactivate: (branchId) => run(() => updateBranch(branchId, { is_active: true })),
    };
  }, [queryClient]);
}
