"use client";

import { RevealCard, RevealGroup, RevealRow } from "@/app/components/motion/Reveal";
import { Badge } from "@/app/components/ui/badge";
import { useTranslation } from "@/app/i18n";
import { ANTRIAN } from "@/app/lib/antrian-ui";
import {
  isForgotten,
  lateMinutes,
  messageState,
  readyMinutes,
  statusSince,
  type QueueColumn,
} from "@/app/lib/antrian-view";
import { formatNumber } from "@/app/lib/format";
import type { QueueOrder } from "@/app/lib/queue-client";
import { cn } from "@/app/lib/utils";
import { useQueueText } from "./useQueueText";

interface QueueColumnsProps {
  columns: QueueColumn[];
  now: number;
  selectedId: string | null;
  onSelect: (id: string) => void;
  /** Admin and owner looking at every branch. */
  showBranch: boolean;
}

/** One column per status with its cards (board "Antrian"). */
export function QueueColumns({ columns, now, selectedId, onSelect, showBranch }: QueueColumnsProps) {
  const { t } = useTranslation();
  return (
    <RevealGroup className={ANTRIAN.columns}>
      {columns.map(({ status, orders }) => (
        <RevealCard key={status} aria-labelledby={`antrian-${status}`} className={ANTRIAN.column}>
          <h2 id={`antrian-${status}`} className={ANTRIAN.columnHead}>
            {t(`antrian.status.${status}`)}
            <span className={ANTRIAN.columnCount}>{formatNumber(orders.length)}</span>
          </h2>
          {orders.length === 0 ? (
            <p className={ANTRIAN.columnEmpty}>{t("antrian.column_empty")}</p>
          ) : (
            <ul className={ANTRIAN.cards}>
              {orders.map((order) => (
                <RevealRow key={order.id}>
                  <QueueCard
                    order={order}
                    now={now}
                    selected={order.id === selectedId}
                    onSelect={() => onSelect(order.id)}
                    showBranch={showBranch}
                  />
                </RevealRow>
              ))}
            </ul>
          )}
        </RevealCard>
      ))}
    </RevealGroup>
  );
}

interface QueueCardProps {
  order: QueueOrder;
  now: number;
  selected: boolean;
  onSelect: () => void;
  showBranch: boolean;
}

function QueueCard({ order, now, selected, onSelect, showBranch }: QueueCardProps) {
  const { t } = useTranslation();
  const text = useQueueText(now);
  const late = lateMinutes(order, now);
  const waited = readyMinutes(order, now);
  const message = messageState(order);
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      className={cn(ANTRIAN.order, late !== null && ANTRIAN.orderLate, selected && ANTRIAN.orderSelected)}
    >
      <span className={ANTRIAN.orderHead}>
        <span className={ANTRIAN.code}>{order.code}</span>
        {late !== null ? (
          <Badge variant="danger">{t("antrian.late", { time: text.length(late) })}</Badge>
        ) : isForgotten(order, now) ? (
          <Badge variant="warning">{t("antrian.forgotten")}</Badge>
        ) : null}
      </span>
      <span className={ANTRIAN.jobs}>{text.jobs(order)}</span>
      <span className={ANTRIAN.customer}>
        {showBranch ? `${order.customer_name} · ${order.branch_name}` : order.customer_name}
      </span>
      <span className={ANTRIAN.times}>
        {waited !== null
          ? t("antrian.card_ready", { ready: text.time(statusSince(order)), waited: text.length(waited) })
          : order.status === "taken"
            ? t("antrian.card_taken", { time: text.time(statusSince(order)) })
            : t("antrian.card_open", { start: text.time(order.events[0].at), due: text.time(order.due_at) })}
      </span>
      {message === null ? null : (
        <span className={message === "failed" ? ANTRIAN.messageFailed : ANTRIAN.message}>
          {t(`antrian.wa.${message}`)}
        </span>
      )}
    </button>
  );
}
