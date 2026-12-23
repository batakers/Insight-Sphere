"use client";

import { useState } from "react";
import { useNow } from "@/app/hooks/useNow";
import { MessageCircle, Printer, Undo2, X } from "lucide-react";
import { Dialog } from "radix-ui";
import { useTranslation } from "@/app/i18n";
import { formatClock, formatFactsDate } from "@/app/lib/beranda-view";
import { formatNumber, formatRupiah } from "@/app/lib/format";
import { RIWAYAT } from "@/app/lib/riwayat-ui";
import { cashLine, detailLines, discountTag, type RiwayatRow } from "@/app/lib/riwayat-view";
import { canShareReceipt } from "@/app/lib/receipt-share";
import { SIZE } from "@/app/lib/spacing";
import { cn } from "@/app/lib/utils";
import { branchLabel, cashierLabel, shortDate } from "../shift-kas/shift-text";
import type { TransactionDetail } from "@/app/types/pos";
import { QueueTimeline } from "../antrian/QueueTimeline";
import { itemDiscountText, methodLabel, percentText } from "./riwayat-text";

export interface RiwayatDetailData {
  row: RiwayatRow;
  /** The items; null while loading or after a failed attempt. */
  detail: TransactionDetail | null;
  detailFailed: boolean;
  retrying: boolean;
  onRetry: () => void;
  onClose: () => void;
  /** Opens the browser's print window; false when the browser blocked it. */
  onPrint: (detail: TransactionDetail) => boolean;
  /** WhatsApp link that sends the digital receipt again (SPEC 4.9). */
  shareUrl: (detail: TransactionDetail) => string;
  /** Admin and owner start a refund here; null for a cashier, who types the receipt number. */
  onRefund: ((detail: TransactionDetail) => void) | null;
}

interface RiwayatDetailProps extends RiwayatDetailData {
  /** Inside the sheet the heading is the dialog's title. */
  inDialog: boolean;
  titleId: string;
}

/** One sale: when and where, what was sold, how the total adds up, and who was involved. */
export function RiwayatDetail({
  row,
  detail,
  detailFailed,
  retrying,
  onRetry,
  onClose,
  onPrint,
  shareUrl,
  onRefund,
  inDialog,
  titleId,
}: RiwayatDetailProps) {
  const { t, lang } = useTranslation();
  const [printBlocked, setPrintBlocked] = useState(false);
  const now = useNow();
  const cash = cashLine(row);
  const branch = branchLabel(t, { storeNbr: row.storeNbr, name: row.branch });
  const mark = discountTag(row);
  // The panel's own answer is newer than the row it was opened from.
  const refunded = detail ? Math.round(detail.refunded_amount) : row.refunded;
  const people = [
    { role: `${t("riwayat.panel.cashier_role")} · ${branch}`, name: cashierLabel(t, row), initial: row.initial },
    ...(mark?.approver
      ? [
          {
            role: t("riwayat.panel.approver_role"),
            name: mark.approver,
            initial: mark.approver.charAt(0).toUpperCase(),
          },
        ]
      : []),
  ];

  const heading = (
    <h2 {...(inDialog ? {} : { id: titleId })} className={RIWAYAT.codeTitle}>
      {row.code}
    </h2>
  );

  return (
    <>
      <div className={RIWAYAT.panelHead}>
        <div className="min-w-0">
          {inDialog ? <Dialog.Title asChild>{heading}</Dialog.Title> : heading}
          <p className={RIWAYAT.panelMeta}>
            {formatFactsDate(`${row.day}T12:00:00+07:00`, lang)} {formatClock(row.minutes, lang)} · {branch}
          </p>
        </div>
        <button type="button" onClick={onClose} aria-label={t("riwayat.panel.close")} className={RIWAYAT.close}>
          <X className={SIZE.iconMd} aria-hidden="true" />
        </button>
      </div>

      <div className={RIWAYAT.chips}>
        <span className={cn(RIWAYAT.chipBase, RIWAYAT.chipGood)}>
          {t("riwayat.panel.paid", { method: methodLabel(t, row) })}
        </span>
        {refunded > 0 ? (
          <span className={cn(RIWAYAT.chipBase, RIWAYAT.chipRefund)}>
            {t("riwayat.tag.refund", { amount: formatRupiah(refunded) })}
          </span>
        ) : null}
      </div>

      {detail?.queue ? (
        <div>
          <p className={`${RIWAYAT.boxLabel} mb-2`}>
            {t("riwayat.tag.queue", { code: detail.queue.code })} · {detail.queue.customer_name}
          </p>
          <QueueTimeline ticket={detail.queue} now={now} />
        </div>
      ) : null}

      <SoldItems detail={detail} failed={detailFailed} retrying={retrying} onRetry={onRetry} />

      <dl aria-label={t("riwayat.panel.sums")} className={RIWAYAT.sums}>
        {mark || row.promo > 0 ? (
          <div className={RIWAYAT.sumRow}>
            <dt className={RIWAYAT.sumLabel}>{t("riwayat.panel.subtotal")}</dt>
            <dd className={RIWAYAT.sumValue}>{formatRupiah(row.subtotal)}</dd>
          </div>
        ) : null}
        {row.promo > 0 ? (
          <div className={RIWAYAT.sumRow}>
            <dt className={RIWAYAT.sumLabel}>{t("riwayat.panel.promo")}</dt>
            <dd className={RIWAYAT.sumValue}>{formatRupiah(-row.promo)}</dd>
          </div>
        ) : null}
        {mark ? (
          <div className={RIWAYAT.sumRow}>
            <dt className={RIWAYAT.sumLabel}>
              {mark.kind === "percent"
                ? t("riwayat.panel.discount_pct", { value: percentText(mark.value) })
                : t("riwayat.panel.discount")}
            </dt>
            <dd className={RIWAYAT.sumValue}>{formatRupiah(-row.discount)}</dd>
          </div>
        ) : null}
        <div className={cn(RIWAYAT.sumRow, (mark || row.promo > 0) && RIWAYAT.sumTotal)}>
          <dt className="font-medium">{t("riwayat.panel.total")}</dt>
          <dd className={RIWAYAT.total}>{formatRupiah(row.total)}</dd>
        </div>
        {cash ? (
          <div className={RIWAYAT.sumRow}>
            <dt className={RIWAYAT.sumLabel}>
              {cash.kind === "unknown"
                ? t("riwayat.panel.cash_received")
                : t(cash.kind === "due" ? "riwayat.panel.cash_due" : "riwayat.panel.cash_change")}
            </dt>
            <dd className={RIWAYAT.sumValue}>
              {cash.kind === "unknown"
                ? t("riwayat.panel.cash_unknown")
                : `${formatRupiah(cash.received)} · ${formatRupiah(cash.amount)}`}
            </dd>
          </div>
        ) : null}
      </dl>

      <div className="flex flex-col gap-2">
        <p className={RIWAYAT.boxLabel}>{t("riwayat.panel.people")}</p>
        <ul className={RIWAYAT.people}>
          {people.map((person) => (
            <li key={person.role} className={RIWAYAT.person}>
              <span aria-hidden="true" className={RIWAYAT.avatarLg}>
                {person.initial}
              </span>
              <span className="min-w-0">
                <span className="block break-words">{person.name}</span>
                <span className={RIWAYAT.timeDay}>{person.role}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>

      {detail && detail.refunds.length > 0 ? <Refunds refunds={detail.refunds} /> : null}

      {onRefund && detail?.refund_state === "expired" ? (
        <p className={RIWAYAT.fieldHelp}>{t("refund.error.expired")}</p>
      ) : null}
      {printBlocked ? (
        <p role="alert" className={cn(RIWAYAT.formError, "m-0")}>
          {t("riwayat.panel.print_blocked")}
        </p>
      ) : null}
      <div className={RIWAYAT.formActions}>
        {onRefund && detail?.refund_state === "open" ? (
          <button type="button" onClick={() => onRefund(detail)} className={RIWAYAT.actionButton}>
            <Undo2 className="size-4" aria-hidden="true" />
            {t("riwayat.refund")}
          </button>
        ) : null}
        {detail && canShareReceipt(detail, now) ? (
          <a href={shareUrl(detail)} target="_blank" rel="noreferrer" className={RIWAYAT.actionButton}>
            <MessageCircle className="size-4" aria-hidden="true" />
            {t("riwayat.panel.send_wa")}
          </a>
        ) : null}
        <button
          type="button"
          disabled={detail == null}
          onClick={() => {
            if (detail) setPrintBlocked(!onPrint(detail));
          }}
          className={RIWAYAT.actionButton}
        >
          <Printer className="size-4" aria-hidden="true" />
          {t("riwayat.panel.print")}
        </button>
      </div>
    </>
  );
}

/** What came back: when, which goods, how much, why, and who handled it. */
function Refunds({ refunds }: { refunds: TransactionDetail["refunds"] }) {
  const { t, lang } = useTranslation();
  return (
    <div className="flex flex-col gap-2">
      <p className={RIWAYAT.boxLabel}>{t("riwayat.refund")}</p>
      <ul className={RIWAYAT.refunds}>
        {refunds.map((refund) => {
          const [hours, minutes] = refund.time.split(":").map(Number);
          return (
            <li key={refund.id} className={RIWAYAT.item}>
              <span className="min-w-0">
                <span className={RIWAYAT.itemName}>
                  {refund.items.map((item) => `${formatNumber(item.quantity)} × ${item.product_name}`).join(", ")}
                </span>
                <span className={RIWAYAT.itemMeta}>
                  {[t(`refund.reason.${refund.reason}`), refund.note].filter(Boolean).join(" · ")}
                </span>
                <span className={RIWAYAT.itemMeta}>
                  {shortDate(refund.date, lang)} {formatClock(hours * 60 + minutes, lang)} ·{" "}
                  {refund.processed_by_name === refund.approved_by_name
                    ? refund.processed_by_name
                    : t("riwayat.panel.refund_people", {
                        name: refund.processed_by_name ?? "—",
                        approver: refund.approved_by_name ?? "—",
                      })}
                </span>
              </span>
              <span className={RIWAYAT.sumValue}>{formatRupiah(-refund.total_amount)}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

interface SoldItemsProps {
  detail: TransactionDetail | null;
  failed: boolean;
  retrying: boolean;
  onRetry: () => void;
}

/** "Barang · 4": name, quantity × price, and the amount before the order discount. */
function SoldItems({ detail, failed, retrying, onRetry }: SoldItemsProps) {
  const { t } = useTranslation();
  const label = t("riwayat.panel.items");

  if (detail == null) {
    return (
      <div className="flex flex-col gap-2">
        <p className={RIWAYAT.boxLabel}>{label}</p>
        {failed ? (
          <>
            <p role="alert" className={RIWAYAT.itemMeta}>
              {t("riwayat.panel.items_failed")}
            </p>
            <button type="button" onClick={onRetry} disabled={retrying} className={cn(RIWAYAT.outlineButton, "self-start")}>
              {t("riwayat.panel.items_retry")}
            </button>
          </>
        ) : (
          <div role="status" aria-label={t("riwayat.panel.items_loading")} className={RIWAYAT.items}>
            <span aria-hidden="true" className={RIWAYAT.itemSkeleton} />
            <span aria-hidden="true" className={RIWAYAT.itemSkeleton} />
          </div>
        )}
      </div>
    );
  }

  const lines = detailLines(detail);
  return (
    <div className="flex flex-col gap-2">
      <p className={RIWAYAT.boxLabel}>
        {label} · {formatNumber(lines.length)}
      </p>
      <ul className={RIWAYAT.items}>
        {lines.map((line) => (
          <li key={line.id} className={RIWAYAT.item}>
            <span className="min-w-0">
              <span className={RIWAYAT.itemName}>{line.name}</span>
              <span className={RIWAYAT.itemMeta}>
                {formatNumber(line.quantity)} × {formatRupiah(line.price)}
              </span>
              {line.discount ? (
                <span className={RIWAYAT.itemMeta}>{itemDiscountText(t, line.discount)}</span>
              ) : null}
            </span>
            <span className={RIWAYAT.sumValue}>{formatRupiah(line.amount)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
