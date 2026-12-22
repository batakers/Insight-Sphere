"use client";

import { useCallback, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { fetchUsers } from "@/app/lib/auth-client";
import { fetchBranches } from "@/app/lib/branch-client";
import { PENGGUNA_RULES } from "@/app/lib/pengguna-view";
import { collectOffsetPages } from "@/app/lib/recent-pages";
import { RIWAYAT_RULES, type RiwayatBranch, type RiwayatUser } from "@/app/lib/riwayat-view";
import { transactionService } from "@/app/services/transactionService";
import type { TransactionListItem } from "@/app/types/pos";
import { PENGGUNA_BRANCHES_KEY, PENGGUNA_USERS_KEY } from "./usePenggunaData";

const MINUTE_MS = 60_000;

/** "all": every sale (admin, owner). "mine": only the signed-in user's own sales. */
export type RiwayatScope = "all" | "mine";

export interface RiwayatDataState {
  /** null until the sales of this day arrived and the names were tried once. */
  transactions: TransactionListItem[] | null;
  /** Empty while unknown, and always for "mine": the API gives accounts to admin and owner only. */
  users: RiwayatUser[];
  branches: RiwayatBranch[];
  /** The page limit was reached: the oldest sales of the day are missing. */
  truncated: boolean;
  isLoading: boolean;
  /** The latest attempt of a list failed. Old rows stay on screen. */
  isError: boolean;
  /** When the sales on screen arrived (device clock, ms). */
  updatedAt: number | null;
  /** "Coba lagi" is running. */
  isRetrying: boolean;
  retry: () => void;
}

const NO_USERS: RiwayatUser[] = [];
const NO_BRANCHES: RiwayatBranch[] = [];

interface RiwayatDataInput {
  day: string;
  today: string;
  scope: RiwayatScope;
  /** Signed-in account: keeps one account's sales out of another's screen. */
  selfId: string | null;
  enabled: boolean;
}

/** Live data for Riwayat transaksi on one WIB day. Today refreshes every minute, a past day does not. */
export function useRiwayatData({ day, today, scope, selfId, enabled }: RiwayatDataInput): RiwayatDataState {
  const [isRetrying, setIsRetrying] = useState(false);

  const transactions = useQuery({
    queryKey: ["riwayat", scope, selfId, day],
    queryFn: () =>
      collectOffsetPages(
        (skip, limit) => {
          const query = { skip, limit, date_from: day, date_to: day };
          return scope === "all"
            ? transactionService.fetchTransactions(query)
            : transactionService.fetchMyTransactions(query);
        },
        { pageSize: RIWAYAT_RULES.fetchLimit, maxPages: RIWAYAT_RULES.maxPages },
      ),
    enabled,
    staleTime: 30_000,
    refetchInterval: day === today ? MINUTE_MS : false,
    refetchOnWindowFocus: true,
  });
  const users = useQuery({
    queryKey: PENGGUNA_USERS_KEY,
    queryFn: () => fetchUsers({ limit: PENGGUNA_RULES.fetchLimit }),
    enabled: enabled && scope === "all",
    staleTime: 5 * MINUTE_MS,
  });
  const branches = useQuery({
    // A cashier only gets their own branch, so that answer has its own key.
    queryKey: scope === "all" ? PENGGUNA_BRANCHES_KEY : ["riwayat", "branches", selfId],
    queryFn: () => fetchBranches({ status: "all", limit: 200 }),
    enabled,
    staleTime: 5 * MINUTE_MS,
  });

  const { refetch: refetchTransactions } = transactions;
  const { refetch: refetchUsers } = users;
  const { refetch: refetchBranches } = branches;
  const retry = useCallback(() => {
    setIsRetrying(true);
    void Promise.all([
      refetchTransactions(),
      refetchBranches(),
      ...(scope === "all" ? [refetchUsers()] : []),
    ]).finally(() => setIsRetrying(false));
  }, [refetchBranches, refetchTransactions, refetchUsers, scope]);

  // Without the names every row would first read "unknown cashier".
  const isLoading =
    enabled && (transactions.isPending || branches.isPending || (scope === "all" && users.isPending));

  return {
    transactions: isLoading ? null : (transactions.data?.items ?? null),
    users: scope === "all" ? (users.data ?? NO_USERS) : NO_USERS,
    branches: branches.data ?? NO_BRANCHES,
    truncated: transactions.data?.truncated ?? false,
    isLoading,
    isError: enabled && (transactions.isError || branches.isError || (scope === "all" && users.isError)),
    updatedAt:
      transactions.data !== undefined && transactions.dataUpdatedAt > 0 ? transactions.dataUpdatedAt : null,
    isRetrying,
    retry,
  };
}
