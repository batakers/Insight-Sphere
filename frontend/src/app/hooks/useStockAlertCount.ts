"use client";

import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/app/context/AuthContext";
import { ROLE_SETS, hasRole } from "@/app/domain/constants";
import { fetchStockSummary } from "@/app/lib/dashboard-client";
import { useBranchScope } from "@/app/hooks/useBranchScope";
import { isDemoDataEnabled } from "@/app/lib/demo-mode";

/**
 * Jumlah barang yang kritis atau sudah habis, untuk angka di menu Inventaris
 * (SPEC 4.11). Angkanya sama dengan kartu stok di Beranda (`KPICards`):
 * `critical + out_of_stock` dari `GET /inventory/stock/summary`, dengan filter
 * cabang yang sama.
 *
 * Mengembalikan `null` (tanpa angka) kalau peran tidak boleh membuka
 * Inventaris, mode demo aktif (tanpa backend), atau datanya belum ada.
 * Sidebar dan sidebar geser HP memakai query yang sama, jadi hanya ada satu
 * permintaan.
 */
export function useStockAlertCount(): number | null {
  const { user, role } = useAuth();
  const storeNbr = useBranchScope().storeNbr ?? undefined;
  const enabled = Boolean(user) && hasRole(ROLE_SETS.inventoryAccess, role) && !isDemoDataEnabled();

  const { data } = useQuery({
    queryKey: ["inventory", "stock-summary", storeNbr ?? "all"],
    queryFn: () => fetchStockSummary(storeNbr),
    enabled,
    refetchInterval: 60_000,
  });

  if (!enabled || !data) return null;
  return data.critical + data.out_of_stock;
}
