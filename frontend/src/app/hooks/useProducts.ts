import { useQuery } from "@tanstack/react-query";
import { productService } from "../services/productService";
import { Product } from "../types/pos";

/**
 * Hook untuk mengelola data produk & stok untuk UI Kasir.
 * 
 * Menggunakan React Query untuk:
 * 1. Caching data produk agar perpindahan antar tab (Transaksi <-> Cek Stok) instan.
 * 2. Background refetching agar data stok tetap segar.
 * 3. Local filtering & searching untuk performa maksimal.
 */
export function useProducts(store_nbr?: number, enabled = true) {
  // Query utama untuk fetch semua produk & stok
  const query = useQuery<Product[]>({
    queryKey: ["pos", "products", store_nbr],
    queryFn: () => productService.getPOSProducts(store_nbr),
    enabled,
    // Stale time pendek (30s) karena stok berubah cepat di lingkungan Kasir
    staleTime: 30_000,
    refetchOnWindowFocus: true,
  });

  return {
    ...query,
    products: query.data || [],
    // Shortcut flags
    isInitialLoading: query.isPending,
  };
}
