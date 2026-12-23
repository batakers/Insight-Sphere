"use client";

import { useState } from "react";
import { Dialog } from "radix-ui";
import { Undo2, X } from "lucide-react";
import { useTranslation } from "@/app/i18n";
import { ANTRIAN } from "@/app/lib/antrian-ui";
import { isForgotten, lateMinutes, nextStatus, previousStatus, type QueueFailure } from "@/app/lib/antrian-view";
import { formatNumber, formatPhoneID, formatRupiah } from "@/app/lib/format";
import { shortTransactionCode } from "@/app/lib/pos-completed-sale";
import type { QueueOrder, QueueStatus } from "@/app/lib/queue-client";
import { SIZE } from "@/app/lib/spacing";
import { useQueueText } from "./useQueueText";

export interface QueueDetailProps {
  order: QueueOrder;
  now: number;
  move: (order: QueueOrder, status: QueueStatus) => Promise<QueueFailure | null>;
  onClose: () => void;
  inDialog: boolean;
  titleId: string;
}

/** One order: where it is, what has to be done, and one button for the next step. */
export function QueueDetail({ order, now, move, onClose, inDialog, titleId }: QueueDetailProps) {
  const { t } = useTranslation();
  const text = useQueueText(now);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<QueueFailure | null>(null);
  const late = lateMinutes(order, now);
  const next = nextStatus(order.status);
  const previous = previousStatus(order.status);
  const open = order.status === "waiting" || order.status === "working";

  const handleMove = async (status: QueueStatus) => {
    setBusy(true);
    setFailure(null);
    const failed = await move(order, status);
    setBusy(false);
    setFailure(failed);
  };

  const heading = (
    <h2 {...(inDialog ? {} : { id: titleId })} className={`${ANTRIAN.codeLarge} m-0`}>
      {order.code}
    </h2>
  );
  return (
    <>
      <div className={ANTRIAN.panelHead}>
        <div className="min-w-0">
          {inDialog ? <Dialog.Title asChild>{heading}</Dialog.Title> : heading}
          <p className={ANTRIAN.panelMeta}>
            {order.customer_name} · {order.branch_name}
          </p>
          {order.customer_phone ? <p className={ANTRIAN.panelMeta}>{formatPhoneID(order.customer_phone)}</p> : null}
        </div>
        <button type="button" onClick={onClose} aria-label={t("antrian.close")} className={ANTRIAN.close}>
          <X className={SIZE.iconMd} aria-hidden="true" />
        </button>
      </div>

      <div className={ANTRIAN.tags}>
        {late === null ? null : <span className={ANTRIAN.tagLate}>{t("antrian.late", { time: text.length(late) })}</span>}
        {isForgotten(order, now) ? <span className={ANTRIAN.tagForgotten}>{t("antrian.forgotten")}</span> : null}
        <span className={ANTRIAN.tagPlain}>{t(`antrian.status.${order.status}`)}</span>
        <span className={ANTRIAN.tagPlain}>
          {t("antrian.paid", { method: order.payment_method === "CASH" ? t("antrian.cash") : order.payment_method })}
        </span>
      </div>

      <ol className={ANTRIAN.timeline} aria-label={t("antrian.timeline")}>
        {order.events.map((event, index) => (
          <li key={`${event.status}-${event.at}`} className={ANTRIAN.step}>
            {open || index < order.events.length - 1 ? <span aria-hidden="true" className={ANTRIAN.stepLine} /> : null}
            <span
              aria-hidden="true"
              className={open && index === order.events.length - 1 ? ANTRIAN.stepDotNow : ANTRIAN.stepDot}
            />
            <span className="min-w-0 flex-1">
              <span className={ANTRIAN.stepHead}>
                {t(`antrian.event.${event.status}`)}
                <span className={ANTRIAN.stepTime}>{text.time(event.at)}</span>
              </span>
              {event.by ? <span className={ANTRIAN.stepDetail}>{event.by}</span> : null}
            </span>
          </li>
        ))}
        {open ? (
          <li className={ANTRIAN.step}>
            <span aria-hidden="true" className={`${ANTRIAN.stepDot} opacity-30`} />
            <span className="min-w-0 flex-1">
              <span className={ANTRIAN.stepHead}>
                {t("antrian.promised")}
                <span className={ANTRIAN.stepTime}>± {text.time(order.due_at)}</span>
              </span>
            </span>
          </li>
        ) : null}
      </ol>

      <div>
        <p className={ANTRIAN.sectionLabel}>{t("antrian.jobs", { count: order.jobs.length })}</p>
        <ul className={ANTRIAN.jobList}>
          {order.jobs.map((job) => (
            <li key={job.name}>{t("antrian.job", { name: job.name, count: formatNumber(job.quantity), unit: job.unit })}</li>
          ))}
        </ul>
      </div>

      <dl className={ANTRIAN.sums}>
        <div className={ANTRIAN.sumRow}>
          <dt className={ANTRIAN.sumLabel}>{t("antrian.transaction")}</dt>
          <dd className={`${ANTRIAN.sumValue} font-mono`}>{shortTransactionCode(order.transaction_id)}</dd>
        </div>
        <div className={ANTRIAN.sumRow}>
          <dt className="font-medium">{t("antrian.total")}</dt>
          <dd className={ANTRIAN.total}>{formatRupiah(order.total_amount)}</dd>
        </div>
      </dl>

      {failure ? (
        <p role="alert" className={`${ANTRIAN.formError} m-0`}>
          {t(`antrian.error.${failure}`)}
        </p>
      ) : null}
      <div className={ANTRIAN.formActions}>
        {previous ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleMove(previous)}
            className={ANTRIAN.actionButton}
          >
            <Undo2 className="size-4" aria-hidden="true" />
            {t("antrian.back")}
          </button>
        ) : null}
        {next ? (
          <button type="button" disabled={busy} onClick={() => void handleMove(next)} className={ANTRIAN.primaryButton}>
            {t(`antrian.next.${next}`)}
          </button>
        ) : null}
      </div>
    </>
  );
}
