"use client";

import { useEffect, useMemo, useRef, useState, type RefObject, type SyntheticEvent } from "react";
import { Dialog } from "radix-ui";
import { Check, Printer } from "lucide-react";
import { useTranslation } from "@/app/i18n";
import { Z } from "@/app/lib/elevation";
import { formatDue } from "@/app/lib/antrian-view";
import { formatRupiah } from "@/app/lib/format";
import { KASIR } from "@/app/lib/kasir-ui";
import { saleHeadline, shortTransactionCode, type CompletedSale } from "@/app/lib/pos-completed-sale";
import type { ReceiptStore } from "@/app/lib/pos-receipt";
import { printReceipt, receiptHtml } from "@/app/lib/print-receipt";
import { SIZE } from "@/app/lib/spacing";
import { cn } from "@/app/lib/utils";
import { ReceiptShare } from "./ReceiptShare";

interface PaymentModalProps {
  /** Penjualan yang sudah dicatat server (total, barang, tanggal, dan jam dari server). */
  sale: CompletedSale;
  /** Kepala dan penutup struk dari pengaturan toko. */
  store: ReceiptStore;
  /** Pengaturan "Buka jendela cetak setelah bayar". */
  autoPrint: boolean;
  /** "Transaksi baru": tutup layar sukses dan mulai pesanan berikutnya. Tanpa pintasan, karena tombol muat ulang browser tidak diambil alih. */
  onClose: () => void;
  /** Fokus kembali ke sini setelah layar ditutup (kolom cari, siap scan). */
  returnFocusRef?: RefObject<HTMLElement | null>;
}

/** Tinggi awal pratinjau sebelum isi struk diukur. */
const PREVIEW_MIN_HEIGHT = 360;

/**
 * PaymentModal — layar sukses bayar (papan "Sukses bayar").
 *
 * Muncul hanya setelah server mencatat transaksi (SPEC 4.10). Kembalian
 * tampil paling besar, dihitung dari total yang dicatat server; QRIS
 * menampilkan totalnya. Di sampingnya ada pratinjau struk 58 mm, yaitu HTML
 * yang sama dengan yang dicetak, jadi pratinjau dan cetakan tidak bisa beda.
 */
export function PaymentModal({ sale, store, autoPrint, onClose, returnFocusRef }: PaymentModalProps) {
  const { t, lang } = useTranslation();
  const printRef = useRef<HTMLButtonElement>(null);
  const [printedAt] = useState(() => new Date());
  const [previewHeight, setPreviewHeight] = useState(PREVIEW_MIN_HEIGHT);
  const headline = saleHeadline(sale);
  const code = shortTransactionCode(sale.transactionId);
  const savedAt = sale.recordedAt
    ? sale.recordedAt.time.slice(0, 5).replace(":", lang === "ID" ? "." : ":")
    : null;

  const html = useMemo(() => receiptHtml(t, lang, sale, store, printedAt), [t, lang, sale, store, printedAt]);

  // Sekali per penjualan. Kalau browser memblokir jendelanya, tombol Cetak struk tetap ada.
  const printed = useRef(false);
  useEffect(() => {
    if (!autoPrint || printed.current) return;
    printed.current = true;
    printReceipt(html);
  }, [autoPrint, html]);

  const fitPreview = (event: SyntheticEvent<HTMLIFrameElement>) => {
    const height = event.currentTarget.contentDocument?.documentElement.scrollHeight;
    if (height) setPreviewHeight(Math.max(PREVIEW_MIN_HEIGHT, height));
  };

  const promo = sale.promo ?? 0;
  const reduced = promo > 0 || sale.discount !== null;
  const headlineLabel =
    headline.kind === "change"
      ? t("kasir.success.change")
      : headline.kind === "amount_due"
        ? t("kasir.success.amount_due")
        : t("kasir.success.total");

  return (
    <Dialog.Root open onOpenChange={(open) => { if (!open) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className={cn(Z.overlay, KASIR.success.overlay)} />
        <Dialog.Content
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            printRef.current?.focus();
          }}
          onCloseAutoFocus={(event) => {
            if (!returnFocusRef?.current) return;
            event.preventDefault();
            returnFocusRef.current.focus();
          }}
          className={cn(Z.modal, KASIR.success.content)}
        >
          <div className={KASIR.success.layout}>
            <section className={KASIR.success.card}>
              <div className={KASIR.success.head}>
                <span className={KASIR.success.check} aria-hidden="true">
                  <Check className="size-6.5" strokeWidth={2.25} />
                </span>
                <div className="min-w-0">
                  <Dialog.Title className={KASIR.success.title}>{t("kasir.success.title")}</Dialog.Title>
                  <p className={KASIR.success.saved}>
                    {savedAt && <>{t("kasir.success.saved", { time: savedAt })} · </>}
                    <span className={KASIR.success.code}>{code}</span>
                  </p>
                </div>
              </div>

              <div className={KASIR.success.box}>
                <div className={KASIR.success.headline}>
                  <span className={KASIR.success.headlineLabel}>{headlineLabel}</span>
                  <span
                    className={cn(
                      KASIR.success.headlineValue,
                      headline.kind === "amount_due" && KASIR.success.headlineDanger,
                    )}
                  >
                    {formatRupiah(headline.amount)}
                  </span>
                </div>
                {headline.kind === "amount_due" && <p className={KASIR.success.hint}>{t("kasir.success.amount_due_hint")}</p>}
                {promo > 0 && (
                  <div className={cn(KASIR.success.row, KASIR.success.rowFirst)}>
                    <span className={KASIR.success.rowLabel}>{t("kasir.promo.label")}</span>
                    <span className={KASIR.success.rowValue}>{formatRupiah(-promo)}</span>
                  </div>
                )}
                {sale.discount && (
                  <div className={cn(KASIR.success.row, promo <= 0 && KASIR.success.rowFirst)}>
                    <span className={KASIR.success.rowLabel}>
                      {sale.discount.approvedBy
                        ? t("kasir.success.discount_by", { name: sale.discount.approvedBy })
                        : t("kasir.discount.label")}
                    </span>
                    <span className={KASIR.success.rowValue}>{formatRupiah(-sale.discount.amount)}</span>
                  </div>
                )}
                {headline.kind !== "total" && (
                  <div className={cn(KASIR.success.row, !reduced && KASIR.success.rowFirst)}>
                    <span className={KASIR.success.rowLabel}>{t("kasir.success.total")}</span>
                    <span className={KASIR.success.rowValue}>{formatRupiah(sale.total)}</span>
                  </div>
                )}
                {sale.cash ? (
                  <div className={KASIR.success.row}>
                    <span className={KASIR.success.rowLabel}>{t("kasir.success.cash_received")}</span>
                    <span className={KASIR.success.rowValue}>{formatRupiah(sale.cash.received)}</span>
                  </div>
                ) : (
                  <div className={cn(KASIR.success.row, !reduced && KASIR.success.rowFirst)}>
                    <span className={KASIR.success.rowLabel}>{t("kasir.success.method")}</span>
                    <span>{t("kasir.success.qris_paid")}</span>
                  </div>
                )}
              </div>

              {sale.queue && (
                <div className={KASIR.success.queue}>
                  <span className={KASIR.success.queueCode}>{sale.queue.code}</span>
                  <span className="min-w-0">
                    <span className="block font-medium">{sale.queue.customerName}</span>
                    {t("kasir.success.queue_due", { time: formatDue(sale.queue.dueAt, printedAt.getTime(), lang) })}
                  </span>
                </div>
              )}

              {sale.receiptCode && (
                <ReceiptShare
                  code={sale.receiptCode}
                  storeName={store.storeName ?? ""}
                  phone={sale.queue?.customerPhone ?? null}
                />
              )}

              <div className={KASIR.success.actions}>
                <button ref={printRef} type="button" onClick={() => printReceipt(html)} className={KASIR.success.print}>
                  <Printer className={SIZE.iconMd} aria-hidden="true" />
                  {t("kasir.success.print")}
                </button>
                <button type="button" onClick={onClose} className={KASIR.success.next}>
                  {t("kasir.success.new")}
                </button>
              </div>
            </section>

            <figure className={KASIR.success.figure}>
              <iframe
                title={t("kasir.success.preview")}
                tabIndex={-1}
                srcDoc={html}
                sandbox="allow-same-origin"
                onLoad={fitPreview}
                style={{ height: previewHeight }}
                className={KASIR.success.paper}
              />
              <figcaption className={KASIR.success.caption}>{t("kasir.success.preview_caption")}</figcaption>
            </figure>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
