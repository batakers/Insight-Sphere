"use client";

import { Skeleton } from "@/app/components/ui/skeleton";
import { useBranchHistory } from "@/app/hooks/useCabangData";
import { useTranslation } from "@/app/i18n";
import { CABANG } from "@/app/lib/cabang-ui";
import { dayText, historyLines, type HistoryLine } from "@/app/lib/cabang-view";
import { ErrorNote } from "../Notes";
import { Timeline, TimelineStep } from "../Timeline";

/** "Jam tutup 20.00 → 21.00", from the audit log of the server. */
export function CabangHistory({ branchId }: { branchId: string }) {
  const { t, lang } = useTranslation();
  const history = useBranchHistory(branchId);
  const lines = history.data ? historyLines(history.data, lang) : null;

  const lineText = (line: HistoryLine) => {
    if (line.kind !== "change" || !line.field) return t(`cabang.history.${line.kind}`);
    const empty = t("cabang.history.empty_value");
    return t("cabang.history.change", {
      field: t(`cabang.history.field.${line.field}`),
      from: line.from ?? empty,
      to: line.to ?? empty,
    });
  };

  return (
    <section className={CABANG.section} aria-label={t("cabang.history.title")}>
      <h3 className={CABANG.sectionTitle}>{t("cabang.history.title")}</h3>
      {lines === null ? (
        history.isError ? (
          <ErrorNote onRetry={history.retry}>{t("cabang.history.error")}</ErrorNote>
        ) : (
          <Skeleton role="status" aria-label={t("cabang.loading")} className="h-10 w-full" />
        )
      ) : lines.length === 0 ? (
        <p className={CABANG.help}>{t("cabang.history.none")}</p>
      ) : (
        <Timeline>
          {lines.map((line, index) => (
            <TimelineStep
              key={line.key}
              last={index === lines.length - 1}
              title={<span className="break-words">{lineText(line)}</span>}
              details={[
                [dayText(line.timestamp, lang), line.actor ? t("cabang.history.by", { name: line.actor }) : null]
                  .filter(Boolean)
                  .join(" · "),
              ]}
            />
          ))}
        </Timeline>
      )}
    </section>
  );
}
