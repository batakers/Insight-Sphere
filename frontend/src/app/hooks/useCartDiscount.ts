import { useEffect, useState } from "react";
import { nextDiscountState, type AppliedDiscount, type DiscountState } from "@/app/lib/pos-discount";
import type { CartItem } from "@/app/types/pos";

const NONE: DiscountState = { status: "none" };

/**
 * Diskon untuk pesanan yang sedang tampil. Kode persetujuan hanya ada di
 * state ini (tidak ditulis ke penyimpanan browser), dan hilang begitu isi
 * keranjang berubah, 5 menit lewat, atau server menolaknya saat bayar.
 */
export function useCartDiscount(items: CartItem[]) {
  const [stored, setStored] = useState<DiscountState>(NONE);

  // Keranjang berubah: diskon dilepas saat render, jadi total lama tidak sempat
  // tampil. Batas waktunya dijaga timer di bawah dan `refresh`.
  const state = nextDiscountState(stored, items, 0);
  if (state !== stored) setStored(state);

  const expiresAt = state.status === "applied" ? (state.discount.approval?.expiresAt ?? null) : null;
  useEffect(() => {
    if (expiresAt === null) return;
    const timer = window.setTimeout(
      () => setStored((current) => nextDiscountState(current, items, Date.now())),
      Math.max(0, expiresAt - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [expiresAt, items]);

  /** Cek lagi tepat sebelum bayar: timer bisa terlambat setelah laptop tidur. */
  const refresh = (): DiscountState => {
    const next = nextDiscountState(state, items, Date.now());
    if (next !== state) setStored(next);
    return next;
  };

  return {
    state,
    discount: state.status === "applied" ? state.discount : null,
    refresh,
    apply: (discount: AppliedDiscount) => setStored({ status: "applied", discount }),
    remove: () => setStored(NONE),
    /** Server menolak persetujuannya saat bayar; isiannya disimpan untuk diminta lagi. */
    reject: () =>
      setStored((current) =>
        current.status === "applied"
          ? { status: "dropped", reason: "rejected", draft: current.discount.draft }
          : current,
      ),
  };
}
