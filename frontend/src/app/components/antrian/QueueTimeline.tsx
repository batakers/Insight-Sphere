"use client";

import { useTranslation } from "@/app/i18n";
import { ANTRIAN } from "@/app/lib/antrian-ui";
import type { QueueTicket } from "@/app/lib/queue-client";
import { useQueueText } from "./useQueueText";

/** Every step with who did it and when, and the promise while the work is not done. */
export function QueueTimeline({ ticket, now }: { ticket: QueueTicket; now: number }) {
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
    <ol className={ANTRIAN.timeline} aria-label={t("antrian.timeline")}>
      {ticket.events.map((event, index) => (
        <li key={`${event.status}-${event.at}`} className={ANTRIAN.step}>
          {open || index < ticket.events.length - 1 ? <span aria-hidden="true" className={ANTRIAN.stepLine} /> : null}
          <span
            aria-hidden="true"
            className={open && index === ticket.events.length - 1 ? ANTRIAN.stepDotNow : ANTRIAN.stepDot}
          />
          <span className="min-w-0 flex-1">
            <span className={ANTRIAN.stepHead}>
              {t(`antrian.event.${event.status}`)}
              <span className={ANTRIAN.stepTime}>{text.time(event.at)}</span>
            </span>
            {event.by ? <span className={ANTRIAN.stepDetail}>{event.by}</span> : null}
            {messageAt(index) ? (
              <span className={ANTRIAN.stepDetail}>{t(`antrian.wa.${messageAt(index)?.status}`)}</span>
            ) : null}
          </span>
        </li>
      ))}
      {open ? (
        <li className={ANTRIAN.step}>
          <span aria-hidden="true" className={`${ANTRIAN.stepDot} opacity-30`} />
          <span className="min-w-0 flex-1">
            <span className={ANTRIAN.stepHead}>
              {t("antrian.promised")}
              <span className={ANTRIAN.stepTime}>± {text.time(ticket.due_at)}</span>
            </span>
          </span>
        </li>
      ) : null}
    </ol>
  );
}
