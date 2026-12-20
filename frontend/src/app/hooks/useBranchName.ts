import { useQuery } from "@tanstack/react-query";
import { fetchBranches } from "@/app/lib/branch-client";

/**
 * Nama cabang untuk nomor cabang akun yang login, dari `GET /branches`.
 * Kasir dan manajer stok hanya menerima cabangnya sendiri dari backend;
 * admin dan pemilik menerima semua cabang aktif. Null selama memuat, kalau
 * akun belum punya cabang, atau kalau cabangnya tidak ditemukan.
 */
export function useBranchName(storeNbr: number | null | undefined): string | null {
  const query = useQuery({
    queryKey: ["kasir", "branches"],
    queryFn: () => fetchBranches({ status: "active" }),
    enabled: storeNbr !== null && storeNbr !== undefined,
    staleTime: 5 * 60_000,
  });
  return query.data?.find((branch) => branch.store_nbr === storeNbr)?.name ?? null;
}
