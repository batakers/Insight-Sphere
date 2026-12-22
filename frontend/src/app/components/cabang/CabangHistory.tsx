"use client";

import { useBranchHistory } from "@/app/hooks/useCabangData";
import { useTranslation } from "@/app/i18n";
import { CABANG } from "@/app/lib/cabang-ui";
import { dayText, historyLines, type HistoryLine } from "@/app/lib/cabang-view";
import { cn } from "@/app/lib/utils";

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
          <p role="alert" className={CABANG.errorNote}>
            <span className="min-w-0 flex-1">{t("cabang.history.error")}</span>
            <button type="button" onClick={history.retry} className={CABANG.outlineButton}>
              {t("cabang.error.retry")}
            </button>
          </p>
        ) : (
          <span role="status" aria-label={t("cabang.loading")} className={cn(CABANG.skeletonBlock, "h-10 w-full")} />
        )
      ) : lines.length === 0 ? (
        <p className={CABANG.help}>{t("cabang.history.none")}</p>
      ) : (
        <ul className={CABANG.history}>
          {lines.map((line) => (
            <li key={line.key} className={CABANG.historyItem}>
              <span aria-hidden="true" className={CABANG.historyDot} />
              <span className="min-w-0 break-words">
                {lineText(line)}
                <span className={CABANG.historyMeta}>
                  {[dayText(line.timestamp, lang), line.actor ? t("cabang.history.by", { name: line.actor }) : null]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
