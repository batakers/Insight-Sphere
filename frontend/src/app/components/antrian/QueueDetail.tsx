"use client";

import { useState } from "react";
import { MessageCircle, Undo2 } from "lucide-react";
import { Badge } from "@/app/components/ui/badge";
import { Button } from "@/app/components/ui/button";
import { useTranslation } from "@/app/i18n";
import { ANTRIAN } from "@/app/lib/antrian-ui";
import {
  isForgotten,
  lateMinutes,
  messageState,
  needsManualMessage,
  nextStatus,
  previousStatus,
  whatsappUrl,
  type QueueFailure,
} from "@/app/lib/antrian-view";
import { formatNumber, formatPhoneID, formatRupiah } from "@/app/lib/format";
import { shortTransactionCode } from "@/app/lib/pos-completed-sale";
import type { QueueMessageKind, QueueOrder, QueueStatus } from "@/app/lib/queue-client";
import { ErrorNote } from "../Notes";
import { PanelHead, PanelMeta, type PanelFrame } from "../PanelHead";
import { QueueTimeline } from "./QueueTimeline";
import { useQueueText } from "./useQueueText";

export interface QueueDetailProps extends PanelFrame {
  order: QueueOrder;
  now: number;
  move: (order: QueueOrder, status: QueueStatus) => Promise<QueueFailure | null>;
  /** Called when the employee opens WhatsApp with the ready text. */
  onManualMessage: (id: string, kind: QueueMessageKind) => void;
  onClose: () => void;
}

/** One order: where it is, what has to be done, and one button for the next step. */
export function QueueDetail({ order, now, move, onManualMessage, onClose, inDialog, titleId }: QueueDetailProps) {
  const { t } = useTranslation();
  const text = useQueueText(now);
  const [busy, setBusy] = useState<QueueStatus | null>(null);
  const [failure, setFailure] = useState<QueueFailure | null>(null);
  const late = lateMinutes(order, now);
  const next = nextStatus(order.status);
  const previous = previousStatus(order.status);
  const manual = needsManualMessage(order) ? order.manual_message : null;

  const handleMove = async (status: QueueStatus) => {
    setBusy(status);
    setFailure(null);
    const failed = await move(order, status);
    setBusy(null);
    setFailure(failed);
  };

  return (
    <>
      <PanelHead
        title={order.code}
        titleClassName={ANTRIAN.codeLarge}
        onClose={onClose}
        inDialog={inDialog}
        titleId={titleId}
      >
        <PanelMeta>
          {order.customer_name} · {order.branch_name}
        </PanelMeta>
        {order.customer_phone ? <PanelMeta>{formatPhoneID(order.customer_phone)}</PanelMeta> : null}
      </PanelHead>

      <div className={ANTRIAN.tags}>
        {late === null ? null : <Badge variant="danger">{t("antrian.late", { time: text.length(late) })}</Badge>}
        {isForgotten(order, now) ? <Badge variant="warning">{t("antrian.forgotten")}</Badge> : null}
        <Badge>{t(`antrian.status.${order.status}`)}</Badge>
        {order.payment_method === null ? null : (
          <Badge>
            {t("antrian.paid", { method: order.payment_method === "CASH" ? t("antrian.cash") : order.payment_method })}
          </Badge>
        )}
      </div>

      <QueueTimeline ticket={order} now={now} />

      <div>
        <p className={ANTRIAN.sectionLabel}>{t("antrian.jobs", { count: order.jobs.length })}</p>
        <ul className={ANTRIAN.jobList}>
          {order.jobs.map((job) => (
            <li key={job.name}>{t("antrian.job", { name: job.name, count: formatNumber(job.quantity), unit: job.unit })}</li>
          ))}
        </ul>
      </div>

      {order.transaction_id === null || order.total_amount === null ? null : (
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
      )}

      {failure ? (
        <ErrorNote>{t(`antrian.error.${failure}`)}</ErrorNote>
      ) : null}
      {manual && order.customer_phone ? (
        <Button asChild variant="outline">
          <a
            href={whatsappUrl(order.customer_phone, manual.text)}
            target="_blank"
            rel="noreferrer"
            onClick={() => onManualMessage(order.id, manual.kind)}
          >
            <MessageCircle aria-hidden="true" />
            {t(messageState(order) === "manual" ? "antrian.wa.again" : "antrian.wa.tell", { name: order.customer_name })}
          </a>
        </Button>
      ) : null}
      <div className={ANTRIAN.formActions}>
        {previous ? (
          <Button
            variant="outline"
            size="lg"
            disabled={busy !== null && busy !== previous}
            busy={busy === previous}
            onClick={() => void handleMove(previous)}
          >
            <Undo2 aria-hidden="true" />
            {t("antrian.back")}
          </Button>
        ) : null}
        {next ? (
          <Button
            size="lg"
            disabled={busy !== null && busy !== next}
            busy={busy === next}
            onClick={() => void handleMove(next)}
          >
            {t(`antrian.next.${next}`)}
          </Button>
        ) : null}
      </div>
    </>
  );
}
