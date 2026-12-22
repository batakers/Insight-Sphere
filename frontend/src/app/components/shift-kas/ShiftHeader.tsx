"use client";

import { useTranslation } from "@/app/i18n";
import { formatFactsDate } from "@/app/lib/beranda-view";
import { formatNumber } from "@/app/lib/format";
import { SHIFT_KAS } from "@/app/lib/shift-kas-ui";
import type { ShiftSummary } from "@/app/lib/shift-kas-view";

interface ShiftHeaderProps {
  /** The WIB day on screen (YYYY-MM-DD). */
  day: string;
  /** null while loading or without data: never zeros. */
  summary: ShiftSummary | null;
  showDemoChip: boolean;
  refreshing: boolean;
}

/** Title and one facts line: "Jumat, 18 Des · 12 shift di 10 cabang · 10 buka, 2 ditutup" (board). */
export function ShiftHeader({ day, summary, showDemoChip, refreshing }: ShiftHeaderProps) {
  const { t, lang } = useTranslation();

  const facts = [formatFactsDate(`${day}T12:00:00+07:00`, lang)];
  if (summary && summary.shifts > 0) {
    const shifts = t(summary.shifts === 1 ? "shiftkas.facts.shifts_one" : "shiftkas.facts.shifts", {
      count: formatNumber(summary.shifts),
    });
    const branches = t(summary.branches === 1 ? "shiftkas.facts.branches_one" : "shiftkas.facts.branches", {
      count: formatNumber(summary.branches),
    });
    facts.push(`${shifts} ${branches}`);
    facts.push(
      [
        summary.open > 0 ? t("shiftkas.facts.open", { count: formatNumber(summary.open) }) : null,
        summary.closed > 0 ? t("shiftkas.facts.closed", { count: formatNumber(summary.closed) }) : null,
      ]
        .filter((part): part is string => part != null)
        .join(", "),
    );
  }

  return (
    <div className={SHIFT_KAS.header}>
      <div className="min-w-0">
        <h1 className={SHIFT_KAS.title}>{t("shiftkas.title")}</h1>
        <p className={SHIFT_KAS.facts}>{facts.join(" · ")}</p>
      </div>
      <div className={SHIFT_KAS.headerTools}>
        {refreshing ? (
          <span role="status" className={SHIFT_KAS.refreshing}>
            <span aria-hidden="true" className={SHIFT_KAS.refreshingDot} />
            {t("shiftkas.refreshing")}
          </span>
        ) : null}
        {showDemoChip ? <span className={SHIFT_KAS.chip}>{t("shiftkas.demo_chip")}</span> : null}
      </div>
    </div>
  );
}
