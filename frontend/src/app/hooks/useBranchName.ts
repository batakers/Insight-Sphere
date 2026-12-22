import { useQuery } from "@tanstack/react-query";
import { fetchBranches, type BranchResponse } from "@/app/lib/branch-client";

const ACTIVE_BRANCHES_KEY = ["branches", "active"] as const;
const FRESH_MS = 5 * 60_000;

/** Active branches the account may see. One request for the whole app. */
export function useActiveBranchesQuery(enabled: boolean) {
  return useQuery({
    queryKey: ACTIVE_BRANCHES_KEY,
    queryFn: () => fetchBranches({ status: "active", limit: 200 }),
    enabled,
    staleTime: FRESH_MS,
  });
}

/** The same list, null until the server answered. */
export function useActiveBranches(enabled: boolean): BranchResponse[] | null {
  return useActiveBranchesQuery(enabled).data ?? null;
}

/**
 * Nama cabang untuk nomor cabang akun yang login, dari `GET /branches`.
 * Kasir dan manajer stok hanya menerima cabangnya sendiri dari backend;
 * admin dan pemilik menerima semua cabang aktif. Null selama memuat, kalau
 * akun belum punya cabang, atau kalau cabangnya tidak ditemukan.
 */
export function useBranchName(storeNbr: number | null | undefined): string | null {
  const branches = useActiveBranches(storeNbr !== null && storeNbr !== undefined);
  return branches?.find((branch) => branch.store_nbr === storeNbr)?.name ?? null;
}
