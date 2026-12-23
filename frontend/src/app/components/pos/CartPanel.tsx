"use client";

import { useEffect, useId, useRef } from "react";
import Link from "next/link";
import { Banknote, Loader2, LockKeyhole, Minus, PauseCircle, Plus, QrCode, RotateCcw, Trash2 } from "lucide-react";
import type { CheckoutFailure } from "@/app/hooks/useCheckout";
import { useTranslation } from "@/app/i18n";
import { formatRupiah } from "@/app/lib/format";
import { KASIR } from "@/app/lib/kasir-ui";
import { canRestoreHeld, productCardState } from "@/app/lib/pos-catalog";
import { shortTransactionCode } from "@/app/lib/pos-completed-sale";
import { linePromo, type DiscountState } from "@/app/lib/pos-discount";
import type { PendingNotice } from "@/app/lib/pos-pending-checkout";
import {
  cashChange,
  nextCashInput,
  PAYMENT_METHODS,
  payBlockReason,
  quickCashAmounts,
  type PaymentMethod,
} from "@/app/lib/pos-payment";
import { SIZE } from "@/app/lib/spacing";
import { cn } from "@/app/lib/utils";
import type { CartItem, CartSummary, Product } from "@/app/types/pos";
import type { QueueDraft, QueueErrors } from "@/app/lib/antrian-view";
import { QuantityField } from "./QuantityField";
import { QueueFields } from "./QueueFields";

interface HeldCart {
  items: CartItem[];
  time: string;
  itemCount: number;
}

interface CartController {
  items: CartItem[];
  addItem: (product: Product) => void;
  removeItem: (productId: string) => void;
  setQuantity: (productId: string, quantity: number) => void;
  setWaiting: (productId: string, waiting: boolean) => void;
  deleteItem: (productId: string) => void;
  clearCart: () => void;
  summary: CartSummary;
  isEmpty: boolean;
  heldCarts: HeldCart[];
  holdCart: () => void;
  restoreCart: (index: number, products: Product[]) => void;
  /** Barang yang tidak ikut dipulihkan karena habis. */
  restoreRemoved: string[];
  deleteHeldCart: (index: number) => void;
}

/** Isian bayar yang disimpan halaman, supaya sama di panel kanan dan lembar HP. */
export interface PaymentDraft {
  method: PaymentMethod;
  /** Uang diterima, dalam rupiah. */
  cashReceived: number;
}

interface CartPanelProps {
  /** `summary` sudah memuat diskon yang disetujui. */
  cart: CartController;
  discount: DiscountState;
  /** False untuk peran yang boleh memberi diskon sendiri (tanpa PIN atasan). */
  discountNeedsApproval: boolean;
  onOpenDiscount: () => void;
  onRemoveDiscount: () => void;
  /** Diskon butuh server, jadi tombolnya mati saat tidak tersambung. */
  online: boolean;
  /** Katalog cabang, untuk batas stok tombol + di baris pesanan. */
  products: Product[];
  payment: PaymentDraft;
  onPaymentChange: (next: PaymentDraft) => void;
  onPay: () => void;
  isSubmitting: boolean;
  /** Pesan gagal bayar terakhir, tampil sekali di atas tombol Bayar. */
  failure: CheckoutFailure | null;
  /** Hasil bayar sebelumnya yang belum pasti, atau sudah tercatat untuk penjualan lain. */
  pendingNotice: PendingNotice | null;
  /** "Mulai transaksi baru": lepaskan id penjualan lama. */
  onStartNewTransaction: () => void;
  /** Riwayat transaksi, kalau peran ini boleh membukanya. */
  historyHref: string | null;
  /** Naik setiap kali F2 ditekan tanpa uang tunai: fokus ke kolom uang. */
  focusCashSignal: number;
  /** Tampilkan "Kurang Rp …" walau kolom uang masih kosong. */
  showCashHint: boolean;
  /** Isian antrian, kalau ada pekerjaan yang ditunggu di pesanan ini. */
  queue: {
    draft: QueueDraft;
    onChange: (draft: QueueDraft) => void;
    minutes: number;
    errors: QueueErrors;
    focusSignal: number;
  } | null;
  /** "aside": kolom kanan desktop; "sheet": lembar bawah di HP dan tablet. */
  variant: "aside" | "sheet";
}

const METHOD_ICON = { CASH: Banknote, QRIS: QrCode } as const;
const METHOD_LABEL = { CASH: "kasir.pay.cash", QRIS: "kasir.pay.qris" } as const;

/**
 * Panel "Pesanan" di Kasir (papan "Kasir"): barang dengan jumlah × harga,
 * total, pilihan Tunai atau QRIS, uang diterima dengan tombol uang cepat dan
 * kembalian, lalu satu tombol besar arang "Bayar Rp …" (F2).
 *
 * Total di sini dihitung dari harga produk terbaru dikurangi diskon yang
 * disetujui; server menghitung ulang dari tabel produk, dan layar sukses
 * memakai total server. Barang promo tampil dengan harga promonya, dan jumlah
 * potongannya di baris Promo.
 */
export function CartPanel({
  cart,
  discount: discountState,
  discountNeedsApproval,
  onOpenDiscount,
  onRemoveDiscount,
  online,
  products,
  payment,
  onPaymentChange,
  onPay,
  isSubmitting,
  failure,
  pendingNotice: notice,
  onStartNewTransaction,
  historyHref,
  focusCashSignal,
  showCashHint,
  queue,
  variant,
}: CartPanelProps) {
  const { t, lang } = useTranslation();
  const ids = useId();
  const cashInputRef = useRef<HTMLInputElement>(null);
  // Hanya permintaan fokus yang datang setelah panel ini tampil.
  const handledFocusSignal = useRef(focusCashSignal);
  const { items, summary, isEmpty, heldCarts } = cart;
  const total = summary.total;
  const discount = discountState.status === "applied" ? discountState.discount : null;
  const locale = lang === "ID" ? "id-ID" : "en-US";
  const percent = (pct: number) => pct.toLocaleString(locale, { maximumFractionDigits: 2 });
  const productById = new Map(products.map((product) => [product.id, product]));
  const change = cashChange(total, payment.cashReceived);
  const blocked = payBlockReason({
    itemCount: summary.itemCount,
    method: payment.method,
    total,
    cashReceived: payment.cashReceived,
    submitting: isSubmitting,
  });
  const cashInputId = `${ids}-cash`;
  const errorId = `${ids}-error`;

  const setMethod = (method: PaymentMethod) => onPaymentChange({ ...payment, method });
  const setCash = (cashReceived: number) => onPaymentChange({ ...payment, cashReceived });
  const canRestore = canRestoreHeld(summary.itemCount);
  const cashHint = showCashHint && payment.cashReceived === 0 && !isEmpty;

  // F2 tanpa uang tunai: pindahkan fokus ke kolom uang di panel yang tampil.
  useEffect(() => {
    if (focusCashSignal === handledFocusSignal.current) return;
    handledFocusSignal.current = focusCashSignal;
    const input = cashInputRef.current;
    if (input && input.offsetParent !== null) input.focus();
  }, [focusCashSignal]);

  return (
    <div className={cn(KASIR.order.panel, variant === "aside" ? KASIR.order.panelAside : KASIR.order.panelSheet)}>
      <div className={KASIR.order.head}>
        <div className="min-w-0">
          <h2 className={KASIR.order.title}>
            <span className={KASIR.order.marker} aria-hidden="true" />
            {t("kasir.order.title")}
          </h2>
          <p className={KASIR.order.count}>{t("kasir.order.items", { count: summary.itemCount })}</p>
        </div>
        <div className="flex shrink-0 items-center">
          <button type="button" onClick={cart.holdCart} disabled={isEmpty} className={KASIR.order.chip}>
            <PauseCircle className={SIZE.iconSm} aria-hidden="true" />
            {t("kasir.order.hold")}
          </button>
          <button type="button" onClick={cart.clearCart} disabled={isEmpty} className={KASIR.order.chip}>
            {t("kasir.order.clear")}
          </button>
        </div>
      </div>

      {heldCarts.length > 0 && (
        <ul className={KASIR.order.held} aria-label={t("kasir.order.held_list")}>
          {heldCarts.map((held, index) => (
            <li key={`${held.time}-${index}`} className={KASIR.order.heldRow}>
              <span className={KASIR.order.heldText}>
                {t("kasir.order.held", { time: held.time, count: held.itemCount })}
              </span>
              <button
                type="button"
                onClick={() => cart.restoreCart(index, products)}
                disabled={!canRestoreHeld(summary.itemCount)}
                aria-describedby={canRestore ? undefined : `${ids}-held-hint`}
                className={KASIR.order.heldAction}
              >
                <RotateCcw className={cn(SIZE.iconSm, "mr-1.5")} aria-hidden="true" />
                {t("kasir.order.restore")}
              </button>
              <button
                type="button"
                onClick={() => cart.deleteHeldCart(index)}
                aria-label={t("kasir.order.delete_held", { time: held.time })}
                className={KASIR.order.heldAction}
              >
                <Trash2 className={SIZE.iconSm} aria-hidden="true" />
              </button>
            </li>
          ))}
          {!canRestore && (
            <li id={`${ids}-held-hint`} className={KASIR.order.heldHint}>
              {t("kasir.order.restore_hint")}
            </li>
          )}
        </ul>
      )}

      {cart.restoreRemoved.length > 0 && (
        <p role="status" className={KASIR.order.restoreNote}>
          {t("kasir.order.restore_removed", { names: cart.restoreRemoved.join(", ") })}
        </p>
      )}

      {isEmpty ? (
        <p className={KASIR.order.emptyText}>{t("kasir.order.empty")}</p>
      ) : (
        <ul className={cn(KASIR.order.list, variant === "aside" && KASIR.order.listAside)} aria-label={t("kasir.order.title")}>
          {items.map((item) => {
            const product = productById.get(item.product_id);
            // Barang yang tidak lagi ada di katalog hanya bisa dikurangi atau dihapus.
            const state = productCardState(
              product ?? { ...item, id: item.product_id, current_stock: item.quantity },
              item.quantity,
            );
            const lineDiscount = discount?.itemAmounts[item.product_id];
            return (
              <li key={item.product_id} className={KASIR.order.line}>
                <span className={KASIR.order.lineName}>{item.name}</span>
                <span className={KASIR.order.lineTotal}>
                  {item.promo && <s className={KASIR.order.lineBefore}>{formatRupiah(item.price * item.quantity)}</s>}
                  {formatRupiah(item.price * item.quantity - linePromo(item))}
                </span>
                <span className={KASIR.order.lineMeta}>
                  {t("kasir.order.line", {
                    qty: item.quantity,
                    unit: item.unit,
                    price: formatRupiah(item.price - (item.promo?.unit ?? 0)),
                  })}
                  {discount && lineDiscount !== undefined && (
                    <span className={KASIR.order.lineDiscount}>
                      {t("kasir.discount.row", { pct: percent(discount.pcts.itemPcts[item.product_id]) })}{" "}
                      {formatRupiah(-lineDiscount)}
                    </span>
                  )}
                  {item.held_quantity !== undefined && (
                    <span className={KASIR.order.lineNote}>
                      {t("kasir.order.capped", { held: item.held_quantity, now: item.quantity })}
                    </span>
                  )}
                  {item.is_service && (
                    <button
                      type="button"
                      aria-pressed={item.waiting === true}
                      aria-label={t("kasir.queue.toggle", { name: item.name })}
                      onClick={() => cart.setWaiting(item.product_id, !item.waiting)}
                      className={cn(KASIR.order.waitChip, item.waiting && KASIR.order.waitChipOn)}
                    >
                      {t(item.waiting ? "kasir.queue.waiting" : "kasir.queue.direct")}
                    </button>
                  )}
                </span>
                <span className={KASIR.order.lineStepper}>
                  {item.is_service && (
                    <button
                      type="button"
                      onClick={() => cart.deleteItem(item.product_id)}
                      aria-label={t("kasir.order.delete_line", { name: item.name })}
                      className={KASIR.order.lineDelete}
                    >
                      <Trash2 className={SIZE.iconSm} aria-hidden="true" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => cart.removeItem(item.product_id)}
                    disabled={!state.canDecrement}
                    aria-label={t("kasir.product.remove_one", { name: item.name })}
                    className={KASIR.card.stepMinus}
                  >
                    <Minus className={SIZE.iconSm} aria-hidden="true" />
                  </button>
                  {item.is_service ? (
                    <QuantityField
                      name={item.name}
                      quantity={item.quantity}
                      onChange={(quantity) => cart.setQuantity(item.product_id, quantity)}
                    />
                  ) : (
                    <span className={KASIR.order.lineQty}>{item.quantity}</span>
                  )}
                  <button
                    type="button"
                    onClick={() => product && cart.addItem(product)}
                    disabled={!product || !state.canIncrement}
                    aria-label={t("kasir.product.add_one", { name: item.name })}
                    className={product && state.canIncrement ? KASIR.card.add : KASIR.card.addDisabled}
                  >
                    <Plus className={SIZE.iconSm} strokeWidth={2.25} aria-hidden="true" />
                  </button>
                </span>
              </li>
            );
          })}
        </ul>
      )}

      {queue && <QueueFields {...queue} />}

      <div className={KASIR.order.totals}>
        {discountState.status === "dropped" && discountState.reason !== "rejected" && (
          <p role="status" className={KASIR.order.restoreNote}>
            {t(`kasir.discount.dropped.${discountState.reason}`)}
          </p>
        )}
        {(discount || summary.promo > 0) && (
          <div className={KASIR.order.sumRow}>
            <span>{t("kasir.discount.subtotal")}</span>
            <span className={KASIR.order.sumValue}>{formatRupiah(summary.subtotal)}</span>
          </div>
        )}
        {summary.promo > 0 && (
          <div className={KASIR.order.sumRow}>
            <span>{t("kasir.promo.label")}</span>
            <span className={KASIR.order.sumValue}>{formatRupiah(-summary.promo)}</span>
          </div>
        )}
        <div className={KASIR.order.sumRow}>
          <span className="min-w-0">
            {!discount
              ? t("kasir.discount.label")
              : discount.pcts.orderPct > 0
                ? t("kasir.discount.row", { pct: percent(discount.pcts.orderPct) })
                : t("kasir.discount.row_items")}
            {discount?.approval && (
              <span className={KASIR.order.discountMeta}>
                {t("kasir.discount.approved_by", {
                  name: discount.approval.approverName,
                  time: new Date(discount.approval.expiresAt).toLocaleTimeString(locale, {
                    hour: "2-digit",
                    minute: "2-digit",
                  }),
                })}
              </span>
            )}
          </span>
          {discount && <span className={KASIR.order.sumValue}>{formatRupiah(-discount.amount)}</span>}
          {/* Tombol yang sama sebelum dan sesudah disetujui, supaya fokus kembali ke sini setelah dialog ditutup. */}
          <div className={cn(KASIR.order.discountActions, discount && KASIR.order.discountActionsApplied)}>
            <button
              type="button"
              onClick={onOpenDiscount}
              disabled={isEmpty || !online || isSubmitting}
              aria-haspopup="dialog"
              className={discount ? KASIR.order.chip : KASIR.order.discountButton}
            >
              {!discount && discountNeedsApproval && <LockKeyhole className={SIZE.iconSm} aria-hidden="true" />}
              {discount
                ? t("kasir.discount.edit")
                : discountNeedsApproval
                  ? t("kasir.discount.ask")
                  : t("kasir.discount.give")}
            </button>
            {discount && (
              <button type="button" onClick={onRemoveDiscount} disabled={isSubmitting} className={KASIR.order.chip}>
                {t("kasir.discount.remove")}
              </button>
            )}
          </div>
        </div>
        <div className={KASIR.order.totalRow}>
          <span className={KASIR.order.totalLabel}>{t("kasir.order.total")}</span>
          <span className={KASIR.order.totalValue}>{formatRupiah(total)}</span>
        </div>
      </div>

      <fieldset className={KASIR.order.methods}>
        <legend className="sr-only">{t("kasir.pay.method")}</legend>
        {PAYMENT_METHODS.map((method) => {
          const Icon = METHOD_ICON[method];
          const checked = payment.method === method;
          return (
            <label
              key={method}
              className={cn(KASIR.order.method, checked ? KASIR.order.methodActive : KASIR.order.methodInactive)}
            >
              <input
                type="radio"
                name={`${ids}-method`}
                value={method}
                checked={checked}
                onChange={() => setMethod(method)}
                className="sr-only"
              />
              <Icon className={SIZE.iconMd} aria-hidden="true" />
              {t(METHOD_LABEL[method])}
            </label>
          );
        })}
      </fieldset>

      {payment.method === "CASH" ? (
        <>
          <div className={KASIR.order.cashRow}>
            <label htmlFor={cashInputId} className={KASIR.order.label}>
              {t("kasir.pay.cash_received")}
              <span className={KASIR.order.field}>
                <span className={KASIR.order.fieldPrefix} aria-hidden="true">
                  {t("common.currency.rupiah")}
                </span>
                <input
                  ref={cashInputRef}
                  id={cashInputId}
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  value={payment.cashReceived > 0 ? formatRupiah(payment.cashReceived, { noPrefix: true }) : ""}
                  onChange={(event) => setCash(nextCashInput(payment.cashReceived, event.target.value, total))}
                  placeholder="0"
                  aria-describedby={failure ? errorId : undefined}
                  className={KASIR.order.fieldInput}
                />
              </span>
            </label>
            <div className={KASIR.order.change} aria-live="polite">
              <span className={KASIR.order.changeLabel}>
                {change < 0 ? t("kasir.pay.short") : t("kasir.pay.change")}
              </span>
              <span className={cn(KASIR.order.changeValue, change < 0 && KASIR.order.changeShort)}>
                {payment.cashReceived > 0 || cashHint ? formatRupiah(Math.abs(change)) : "—"}
              </span>
            </div>
          </div>
          <div className={KASIR.order.quick} role="group" aria-label={t("kasir.pay.quick")}>
            <button type="button" onClick={() => setCash(total)} disabled={isEmpty} className={KASIR.order.quickChip}>
              {t("kasir.pay.exact")}
            </button>
            {quickCashAmounts(total).map((amount) => (
              <button key={amount} type="button" onClick={() => setCash(amount)} className={KASIR.order.quickChip}>
                {formatRupiah(amount)}
              </button>
            ))}
          </div>
        </>
      ) : (
        <p className={KASIR.order.qrisNote}>{t("kasir.pay.qris_note")}</p>
      )}

      {failure && (
        <div id={errorId} role="alert" className={KASIR.order.error}>
          <p className={KASIR.order.errorTitle}>{failure.title}</p>
          <p>{failure.description}</p>
        </div>
      )}

      {notice?.kind === "unclear" && (
        <div role="status" className={cn(KASIR.order.notice, KASIR.order.noticeWarning)}>
          <p className={KASIR.order.errorTitle}>{t("kasir.pending.unclear.title")}</p>
          <p>{notice.changed ? t("kasir.pending.unclear.changed") : t("kasir.pending.unclear.desc")}</p>
          <p className={KASIR.order.noticeMeta}>
            {t("kasir.pending.unclear.since", {
              time: new Date(notice.startedAt).toLocaleString(lang === "ID" ? "id-ID" : "en-US", {
                day: "numeric",
                month: "short",
                hour: "2-digit",
                minute: "2-digit",
              }),
            })}
          </p>
        </div>
      )}
      {notice?.kind === "recorded" && (
        <div role="alert" className={cn(KASIR.order.notice, KASIR.order.noticeDanger)}>
          <p className={KASIR.order.errorTitle}>
            {notice.total !== null && notice.transactionId
              ? t("kasir.pending.recorded.title", {
                  amount: formatRupiah(notice.total),
                  code: shortTransactionCode(notice.transactionId),
                })
              : t("kasir.pending.recorded.title_other")}
          </p>
          <p>{t("kasir.pending.recorded.desc")}</p>
          <div className={KASIR.order.noticeActions}>
            {historyHref && (
              <Link href={historyHref} className={KASIR.order.noticeAction}>
                {t("kasir.pending.view_history")}
              </Link>
            )}
            <button type="button" onClick={onStartNewTransaction} className={KASIR.order.noticeAction}>
              {t("kasir.pending.new")}
            </button>
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={onPay}
        disabled={blocked !== null}
        aria-keyshortcuts="F2"
        className={KASIR.order.pay}
      >
        {isSubmitting ? (
          <>
            <Loader2 className={cn(SIZE.iconMd, "animate-spin")} aria-hidden="true" />
            {t("kasir.pay.saving")}
          </>
        ) : (
          <>
            <span className="tabular-nums">{t("kasir.pay.button", { amount: formatRupiah(total) })}</span>
            <kbd className={KASIR.order.payKbd}>F2</kbd>
          </>
        )}
      </button>
    </div>
  );
}
