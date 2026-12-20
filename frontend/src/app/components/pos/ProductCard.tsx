"use client";

import { Minus, Package, Plus } from "lucide-react";
import type { Product } from "@/app/types/pos";
import { useTranslation } from "@/app/i18n";
import { formatRupiah } from "@/app/lib/format";
import { KASIR } from "@/app/lib/kasir-ui";
import { productCardState } from "@/app/lib/pos-catalog";
import { SIZE } from "@/app/lib/spacing";
import { cn } from "@/app/lib/utils";

interface ProductCardProps {
  product: Product;
  /** Jumlah barang ini di pesanan. */
  quantityInCart: number;
  onAdd: () => void;
  onRemove: () => void;
}

/**
 * Kartu produk di katalog Kasir (papan "Kasir"): tempat foto, nama, stok
 * asli dari cabang, harga, dan tombol bulat arang "+" 44 px. Barang yang
 * sudah di pesanan menampilkan − / + di baris sendiri, dan stok 0 tampil
 * "Habis" tanpa bisa ditambah. Aturannya ada di `productCardState`.
 */
export function ProductCard({ product, quantityInCart, onAdd, onRemove }: ProductCardProps) {
  const { t } = useTranslation();
  const state = productCardState(product, quantityInCart);
  const soldOut = state.status === "out_of_stock";
  const name = product.name;

  return (
    <article className={cn(KASIR.card.base, state.inCart ? KASIR.card.ringSelected : KASIR.card.ring)}>
      <div className={KASIR.card.photo}>
        {product.image_url ? (
          // eslint-disable-next-line @next/next/no-img-element -- foto produk dari URL backend, ukurannya bebas
          <img src={product.image_url} alt="" className={KASIR.card.photoImage} loading="lazy" />
        ) : (
          <Package className="size-8" strokeWidth={1.5} aria-hidden="true" />
        )}
        {soldOut ? (
          <span className={cn(KASIR.card.tag, KASIR.card.tagNeutral)}>{t("kasir.product.out_of_stock")}</span>
        ) : state.lowStock ? (
          <span className={cn(KASIR.card.tag, KASIR.card.tagWarning)}>
            {t("kasir.product.low_stock", { count: product.current_stock })}
          </span>
        ) : null}
      </div>

      <h3 className={cn(KASIR.card.name, soldOut && KASIR.card.nameMuted)}>{name}</h3>
      {!product.is_service && (
        <p className={KASIR.card.stock}>
          {t("kasir.product.stock", { count: product.current_stock, unit: product.unit })}
        </p>
      )}

      {state.inCart ? (
        <>
          <p className={cn(KASIR.card.price, "mt-auto", soldOut && KASIR.card.priceMuted)}>
            {formatRupiah(product.base_price)}
          </p>
          <div className={KASIR.card.stepper}>
            <button
              type="button"
              onClick={onRemove}
              disabled={!state.canDecrement}
              aria-label={t("kasir.product.remove_one", { name })}
              className={KASIR.card.stepMinus}
            >
              <Minus className={SIZE.iconMd} aria-hidden="true" />
            </button>
            <span className={KASIR.card.stepQty} aria-live="polite">
              {state.quantity}
            </span>
            <button
              type="button"
              onClick={onAdd}
              disabled={!state.canIncrement}
              aria-label={t("kasir.product.add_one", { name })}
              className={state.canIncrement ? KASIR.card.add : KASIR.card.addDisabled}
            >
              <Plus className={SIZE.iconMd} strokeWidth={2.25} aria-hidden="true" />
            </button>
          </div>
        </>
      ) : (
        <div className={KASIR.card.footer}>
          <span className={cn(KASIR.card.price, soldOut && KASIR.card.priceMuted)}>
            {formatRupiah(product.base_price)}
          </span>
          <button
            type="button"
            onClick={onAdd}
            disabled={!state.canIncrement}
            aria-label={soldOut ? t("kasir.product.sold_out", { name }) : t("kasir.product.add", { name })}
            className={state.canIncrement ? KASIR.card.add : KASIR.card.addDisabled}
          >
            <Plus className={SIZE.iconMd} strokeWidth={2.25} aria-hidden="true" />
          </button>
        </div>
      )}
    </article>
  );
}
