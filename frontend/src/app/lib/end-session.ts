/**
 * Menutup sesi di perangkat: keluar dari akun, atau server bilang sesi habis.
 *
 * `queryClient.clear()` tidak dipakai karena ikut menghapus pemantau "siapa
 * yang masuk" yang masih terpasang. Pemantau itu lalu mengambil ulang, ditolak
 * lagi, dan layar macet di tengah jalan.
 */
import type { QueryClient } from "@tanstack/react-query";

export const ME_QUERY_KEY = ["auth", "me"] as const;

/** `false` kalau sesinya memang sudah ditutup, jadi pesannya tidak berulang. */
export function endSession(client: QueryClient): boolean {
  const wasOpen = client.getQueryData(ME_QUERY_KEY) !== null;
  client.setQueryData(ME_QUERY_KEY, null);
  client.removeQueries({
    predicate: ({ queryKey }) => !(queryKey[0] === ME_QUERY_KEY[0] && queryKey[1] === ME_QUERY_KEY[1]),
  });
  client.getMutationCache().clear();
  return wasOpen;
}
