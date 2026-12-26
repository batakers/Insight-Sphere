"use client";

import { useTranslation } from "@/app/i18n";
import type { QueueTicket } from "@/app/lib/queue-client";
import { Timeline, TimelineStep } from "../Timeline";
import { useQueueText } from "./useQueueText";

/** Every step with who did it and when, and the promise while the work is not done. */
export function QueueTimeline({ ticket, now }: { ticket: Omit<QueueTicket, "transaction_id">; now: number }) {
  const { t } = useTranslation();
  const text = useQueueText(now);
  /** The message that belongs to a step: one when the order came in, one when it was ready. */
  const messageAt = (index: number) => {
    const { status } = ticket.events[index];
    const last = ticket.events.map((event) => event.status).lastIndexOf(status) === index;
    const kind = status === "waiting" ? "created" : status === "ready" ? "ready" : null;
    return last ? ticket.messages.find((message) => message.kind === kind) : undefined;
  };
  const open = ticket.status === "waiting" || ticket.status === "working";
  return (
    <Timeline aria-label={t("antrian.timeline")}>
      {ticket.events.map((event, index) => {
        const newest = index === ticket.events.length - 1;
        const message = messageAt(index);
        return (
          <TimelineStep
            key={`${event.status}-${event.at}`}
            title={t(`antrian.event.${event.status}`)}
            time={text.time(event.at)}
            details={[event.by, message ? t(`antrian.wa.${message.status}`) : null]}
            state={open && newest ? "now" : "done"}
            last={!open && newest}
          />
        );
      })}
      {open ? <TimelineStep title={t("antrian.promised")} time={`± ${text.time(ticket.due_at)}`} state="later" last /> : null}
    </Timeline>
  );
}
