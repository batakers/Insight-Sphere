"use client";

import { useEffect, useId, useRef } from "react";
import Link from "next/link";
import { Banknote, Loader2, LockKeyhole, Minus, PauseCircle, Plus, QrCode, RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@/app/components/ui/button";
import { Empty, EmptyDescription } from "@/app/components/ui/empty";
import { InputGroup, InputGroupInput } from "@/app/components/ui/input-group";
import { Kbd } from "@/app/components/ui/kbd";
import { RadioCard, RadioCards } from "@/app/components/ui/radio-group";
import { Toggle } from "@/app/components/ui/toggle";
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
import { cn } from "@/app/lib/utils";
import type { CartItem, CartSummary, Product } from "@/app/types/pos";
import type { QueueDraft, QueueErrors } from "@/app/lib/antrian-view";
import { ErrorNote, Note } from "../Notes";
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
    demo: boolean;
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
  const aside = variant === "aside";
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
    <div className={cn(KASIR.order.panel, aside ? KASIR.order.panelAside : KASIR.order.panelSheet)}>
      <div className={aside ? KASIR.order.bodyAside : "contents"}>
        <div className={KASIR.order.head}>
          <div className="min-w-0">
            <h2 className={KASIR.order.title}>
              <span className={KASIR.order.marker} aria-hidden="true" />
              {t("kasir.order.title")}
            </h2>
            <p className={KASIR.order.count}>{t("kasir.order.items", { count: summary.itemCount })}</p>
          </div>
          <div className="flex shrink-0 items-center">
            <Button variant="ghost" onClick={cart.holdCart} disabled={isEmpty} className="px-3">
              <PauseCircle aria-hidden="true" />
              {t("kasir.order.hold")}
            </Button>
            <Button variant="ghost" onClick={cart.clearCart} disabled={isEmpty} className="px-3">
              {t("kasir.order.clear")}
            </Button>
          </div>
        </div>

        {heldCarts.length > 0 && (
          <ul className={KASIR.order.held} aria-label={t("kasir.order.held_list")}>
            {heldCarts.map((held, index) => (
              <li key={`${held.time}-${index}`} className={KASIR.order.heldRow}>
                <span className={KASIR.order.heldText}>
                  {t("kasir.order.held", { time: held.time, count: held.itemCount })}
                </span>
                <Button
                  variant="ghost"
                  onClick={() => cart.restoreCart(index, products)}
                  disabled={!canRestoreHeld(summary.itemCount)}
                  aria-describedby={canRestore ? undefined : `${ids}-held-hint`}
                  className="px-3 text-text-primary"
                >
                  <RotateCcw aria-hidden="true" />
                  {t("kasir.order.restore")}
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => cart.deleteHeldCart(index)}
                  aria-label={t("kasir.order.delete_held", { time: held.time })}
                >
                  <Trash2 aria-hidden="true" />
                </Button>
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
          <Note className="text-small">
            {t("kasir.order.restore_removed", { names: cart.restoreRemoved.join(", ") })}
          </Note>
        )}

        {isEmpty ? (
          <Empty className="flex-1 justify-center py-8">
            <EmptyDescription className="text-body">{t("kasir.order.empty")}</EmptyDescription>
          </Empty>
        ) : (
          <ul
            className={cn(KASIR.order.list, aside && (items.length > 2 ? KASIR.order.listAside : KASIR.order.listShort))}
            aria-label={t("kasir.order.title")}
          >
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
                      <Toggle
                        pressed={item.waiting === true}
                        aria-label={t("kasir.queue.toggle", { name: item.name })}
                        onClick={() => cart.setWaiting(item.product_id, !item.waiting)}
                        className={KASIR.order.waitChip}
                      >
                        {t(item.waiting ? "kasir.queue.waiting" : "kasir.queue.direct")}
                      </Toggle>
                    )}
                  </span>
                  <span className={KASIR.order.lineStepper}>
                    {item.is_service && (
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => cart.deleteItem(item.product_id)}
                        aria-label={t("kasir.order.delete_line", { name: item.name })}
                      >
                        <Trash2 aria-hidden="true" />
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      size="icon"
                      onClick={() => cart.removeItem(item.product_id)}
                      disabled={!state.canDecrement}
                      aria-label={t("kasir.product.remove_one", { name: item.name })}
                    >
                      <Minus aria-hidden="true" />
                    </Button>
                    {item.is_service ? (
                      <QuantityField
                        name={item.name}
                        quantity={item.quantity}
                        onChange={(quantity) => cart.setQuantity(item.product_id, quantity)}
                      />
                    ) : (
                      <span className={KASIR.order.lineQty}>{item.quantity}</span>
                    )}
                    <Button
                      size="icon"
                      onClick={() => product && cart.addItem(product)}
                      disabled={!product || !state.canIncrement}
                      aria-label={t("kasir.product.add_one", { name: item.name })}
                    >
                      <Plus strokeWidth={2.25} aria-hidden="true" />
                    </Button>
                  </span>
                </li>
              );
            })}
          </ul>
        )}

        {queue && <QueueFields {...queue} />}

        <div className={KASIR.order.totals}>
          {discountState.status === "dropped" && discountState.reason !== "rejected" && (
            <Note className="text-small">{t(`kasir.discount.dropped.${discountState.reason}`)}</Note>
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
              <Button
                variant={discount ? "ghost" : "outline"}
                onClick={onOpenDiscount}
                disabled={isEmpty || !online || isSubmitting}
                aria-haspopup="dialog"
                className="px-3"
              >
                {!discount && discountNeedsApproval && <LockKeyhole className="size-3.5" aria-hidden="true" />}
                {discount
                  ? t("kasir.discount.edit")
                  : discountNeedsApproval
                    ? t("kasir.discount.ask")
                    : t("kasir.discount.give")}
              </Button>
              {discount && (
                <Button variant="ghost" onClick={onRemoveDiscount} disabled={isSubmitting} className="px-3">
                  {t("kasir.discount.remove")}
                </Button>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className={aside ? KASIR.order.footAside : "contents"}>
        <div className={KASIR.order.totalRow}>
          <span className={KASIR.order.totalLabel}>{t("kasir.order.total")}</span>
          <span className={KASIR.order.totalValue}>{formatRupiah(total)}</span>
        </div>

        <RadioCards
          aria-label={t("kasir.pay.method")}
          value={payment.method}
          onValueChange={(method) => setMethod(method as PaymentMethod)}
        >
          {PAYMENT_METHODS.map((method) => {
            const Icon = METHOD_ICON[method];
            return (
              <RadioCard key={method} value={method}>
                <Icon className="size-4.5" aria-hidden="true" />
                {t(METHOD_LABEL[method])}
              </RadioCard>
            );
          })}
        </RadioCards>

        {payment.method === "CASH" ? (
          <>
            <div className={KASIR.order.cashRow}>
              <label htmlFor={cashInputId} className={KASIR.order.label}>
                {t("kasir.pay.cash_received")}
                <InputGroup>
                  <span aria-hidden="true">{t("common.currency.rupiah")}</span>
                  <InputGroupInput
                    ref={cashInputRef}
                    id={cashInputId}
                    inputMode="numeric"
                    value={payment.cashReceived > 0 ? formatRupiah(payment.cashReceived, { noPrefix: true }) : ""}
                    onChange={(event) => setCash(nextCashInput(payment.cashReceived, event.target.value, total))}
                    placeholder="0"
                    aria-describedby={failure ? errorId : undefined}
                    className="text-body-lg"
                  />
                </InputGroup>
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
              <Button variant="secondary" onClick={() => setCash(total)} disabled={isEmpty} className="px-3.5 font-normal">
                {t("kasir.pay.exact")}
              </Button>
              {quickCashAmounts(total).map((amount) => (
                <Button
                  key={amount}
                  variant="secondary"
                  onClick={() => setCash(amount)}
                  className="px-3.5 font-normal tabular-nums"
                >
                  {formatRupiah(amount)}
                </Button>
              ))}
            </div>
          </>
        ) : (
          <p className={KASIR.order.qrisNote}>{t("kasir.pay.qris_note")}</p>
        )}

        {failure && (
          <ErrorNote id={errorId} className="text-small">
            <span className="block font-medium">{failure.title}</span>
            {failure.description}
          </ErrorNote>
        )}

        {notice?.kind === "unclear" && (
          <Note className="text-small">
            <span className="block font-medium">{t("kasir.pending.unclear.title")}</span>
            {notice.changed ? t("kasir.pending.unclear.changed") : t("kasir.pending.unclear.desc")}
            <span className="block text-caption tabular-nums">
              {t("kasir.pending.unclear.since", {
                time: new Date(notice.startedAt).toLocaleString(lang === "ID" ? "id-ID" : "en-US", {
                  day: "numeric",
                  month: "short",
                  hour: "2-digit",
                  minute: "2-digit",
                }),
              })}
            </span>
          </Note>
        )}
        {notice?.kind === "recorded" && (
          <Note tone="danger" role="alert" className="text-small">
            <span className="block font-medium">
              {notice.total !== null && notice.transactionId
                ? t("kasir.pending.recorded.title", {
                    amount: formatRupiah(notice.total),
                    code: shortTransactionCode(notice.transactionId),
                  })
                : t("kasir.pending.recorded.title_other")}
            </span>
            {t("kasir.pending.recorded.desc")}
            <span className="mt-2 flex flex-wrap gap-2">
              {historyHref && (
                <Button asChild variant="outline">
                  <Link href={historyHref}>{t("kasir.pending.view_history")}</Link>
                </Button>
              )}
              <Button variant="outline" onClick={onStartNewTransaction}>
                {t("kasir.pending.new")}
              </Button>
            </span>
          </Note>
        )}

        <Button size="xl" onClick={onPay} disabled={blocked !== null} aria-keyshortcuts="F2" className={KASIR.order.pay}>
          {isSubmitting ? (
            <>
              <Loader2 className="animate-spin" aria-hidden="true" />
              {t("kasir.pay.saving")}
            </>
          ) : (
            <>
              <span className="tabular-nums">{t("kasir.pay.button", { amount: formatRupiah(total) })}</span>
              <Kbd className={KASIR.order.payKbd}>F2</Kbd>
            </>
          )}
        </Button>
      </div>
    </div>
  );
}
