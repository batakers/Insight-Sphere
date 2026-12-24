/**
 * Pesanan Kasir di perangkat ini: yang sedang dibuat dan yang ditahan. Disimpan
 * per pengguna dan cabang, supaya tidak hilang saat halaman dimuat ulang dan
 * tidak terbawa ke akun lain di komputer yang sama.
 *
 * Tanpa import nilai, supaya bisa dites langsung dengan node:test.
 */
import type { CartItem } from "../types/pos";

export interface HeldCart {
  items: CartItem[];
  time: string;
  itemCount: number;
}

export interface SavedOrders {
  items: CartItem[];
  held: HeldCart[];
}

export function cartStorageKey(userId: string | null, storeNbr: number | null): string | null {
  return userId === null || storeNbr === null ? null : `pos_cart_v2:${userId}:${storeNbr}`;
}

/** Isi penyimpanan yang rusak dibaca sebagai "belum ada pesanan". */
export function parseSavedOrders(raw: string | null): SavedOrders {
  try {
    const saved = JSON.parse(raw ?? "null") as Partial<SavedOrders> | null;
    return {
      items: Array.isArray(saved?.items) ? saved.items : [],
      held: Array.isArray(saved?.held) ? saved.held : [],
    };
  } catch {
    return { items: [], held: [] };
  }
}
