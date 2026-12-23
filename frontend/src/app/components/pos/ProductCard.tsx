"use client";

import { Minus, Package, Plus } from "lucide-react";
import type { CartPromo, Product } from "@/app/types/pos";
import { useTranslation } from "@/app/i18n";
import { formatNumber, formatRupiah } from "@/app/lib/format";
import { KASIR } from "@/app/lib/kasir-ui";
import { productCardState } from "@/app/lib/pos-catalog";
import { SIZE } from "@/app/lib/spacing";
import { cn } from "@/app/lib/utils";
import { QuantityField } from "./QuantityField";

interface ProductCardProps {
  product: Product;
  /** Jumlah barang ini di pesanan. */
  quantityInCart: number;
  /** Promo yang berlaku untuk harga biasanya. */
  promo: CartPromo | null;
  onAdd: () => void;
  onRemove: () => void;
  /** Jumlah yang diketik, untuk layanan. */
  onQuantity: (quantity: number) => void;
}

/**
 * Kartu produk di katalog Kasir (papan "Kasir"): tempat foto, nama, stok
 * asli dari cabang, harga, dan tombol bulat arang "+" 44 px. Barang yang
 * sudah di pesanan menampilkan − / + di baris sendiri, dan stok 0 tampil
 * "Habis" tanpa bisa ditambah. Aturannya ada di `productCardState`.
 *
 * Layanan tidak punya foto dan stok: kartunya memuat satuan dan harga
 * bertingkat, dan jumlahnya bisa diketik.
 */
export function ProductCard({ product, quantityInCart, promo, onAdd, onRemove, onQuantity }: ProductCardProps) {
  const { t } = useTranslation();
  const state = productCardState(product, quantityInCart);
  const soldOut = state.status === "out_of_stock";
  const name = product.name;
  const promoText = promo ? t("kasir.promo.tag", { amount: formatRupiah(-promo.unit) }) : null;
  const price = (
    <>
      {formatRupiah(product.base_price - (promo?.unit ?? 0))}
      {promo && <s className={KASIR.card.priceBefore}>{formatRupiah(product.base_price)}</s>}
    </>
  );

  return (
    <article className={cn(KASIR.card.base, state.inCart ? KASIR.card.ringSelected : KASIR.card.ring)}>
      {!product.is_service && (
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
          {promoText && <span className={cn(KASIR.card.tag, KASIR.card.tagPromo)}>{promoText}</span>}
        </div>
      )}

      <h3 className={cn(KASIR.card.name, soldOut && KASIR.card.nameMuted)}>{name}</h3>
      <p className={KASIR.card.stock}>
        {product.is_service
          ? t("kasir.product.per_unit", { unit: product.unit })
          : t("kasir.product.stock", { count: product.current_stock, unit: product.unit })}
        {product.tiers?.slice(1).map((tier) => (
          <span key={tier.min_quantity} className="block">
            {t("kasir.product.tier", { quantity: formatNumber(tier.min_quantity), price: formatRupiah(tier.price) })}
          </span>
        ))}
      </p>

      {product.is_service && promoText && <span className={KASIR.card.promoPill}>{promoText}</span>}

      {state.inCart ? (
        <>
          <p className={cn(KASIR.card.price, "mt-auto", soldOut && KASIR.card.priceMuted)}>{price}</p>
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
            {product.is_service ? (
              <QuantityField name={name} quantity={state.quantity} onChange={onQuantity} />
            ) : (
              <span className={KASIR.card.stepQty} aria-live="polite">
                {state.quantity}
              </span>
            )}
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
          <span className={cn(KASIR.card.price, soldOut && KASIR.card.priceMuted)}>{price}</span>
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
