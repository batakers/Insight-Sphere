"use client";

import { useTranslation } from "@/app/i18n";
import { duration, formatDue } from "@/app/lib/antrian-view";
import type { QueueOrder } from "@/app/lib/queue-client";

/** Texts that the card and the panel share. */
export function useQueueText(now: number) {
  const { t, lang } = useTranslation();
  return {
    time: (iso: string) => formatDue(iso, now, lang),
    /** "28 mnt", "2 jam 5 mnt", "3 hari". */
    length: (minutes: number) => {
      const value = duration(minutes);
      if ("days" in value) return t("antrian.days", { count: value.days });
      if ("hours" in value) return t("antrian.hours", { hours: value.hours, minutes: value.minutes });
      return t("antrian.minutes", { minutes: value.minutes });
    },
    jobs: (order: Pick<QueueOrder, "jobs">) =>
      order.jobs.map((job) => t("antrian.job", { name: job.name, count: job.quantity, unit: job.unit })).join(" + "),
  };
}
