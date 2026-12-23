"use client";

import Link from "next/link";
import { useNow } from "@/app/hooks/useNow";
import { useQueueBoard } from "@/app/hooks/useQueue";
import { useTranslation } from "@/app/i18n";
import { lateMinutes, stripOrders } from "@/app/lib/antrian-view";
import { KASIR } from "@/app/lib/kasir-ui";
import { cn } from "@/app/lib/utils";
import { useQueueText } from "../antrian/useQueueText";

/** Antrian cabang ini di atas katalog Kasir (papan "Kasir"): yang lewat janji dan yang siap diambil dulu. */
export function QueueStrip({ storeNbr }: { storeNbr: number }) {
  const { t } = useTranslation();
  const now = useNow();
  const text = useQueueText(now);
  const { board } = useQueueBoard(storeNbr, true);
  const orders = stripOrders(board?.items ?? [], now);
  if (orders.length === 0) return null;
  return (
    <ul aria-label={t("kasir.queue.strip")} className={KASIR.queue.strip}>
      {orders.map((order) => {
        const late = lateMinutes(order, now);
        return (
          <li key={order.id} className="shrink-0">
            <Link href="/antrian" className={cn(KASIR.queue.stripItem, late !== null && KASIR.queue.stripLate)}>
              <span className="font-medium tabular-nums">{order.code}</span>
              <span className={KASIR.queue.stripJob}>{order.jobs[0]?.name}</span>
              <span className={KASIR.queue.stripState}>
                {late === null ? t(`antrian.status.${order.status}`) : t("antrian.late", { time: text.length(late) })}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
