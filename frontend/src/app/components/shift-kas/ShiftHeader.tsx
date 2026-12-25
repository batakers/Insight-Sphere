"use client";

import { Badge } from "@/app/components/ui/badge";
import { useTranslation } from "@/app/i18n";
import { formatFactsDate } from "@/app/lib/beranda-view";
import { formatNumber } from "@/app/lib/format";
import type { ShiftSummary } from "@/app/lib/shift-kas-view";
import { RefreshingBadge } from "../Notes";
import { PageFacts } from "../PageFacts";
import { PageHead } from "../PageHead";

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
    <PageHead
      title={t("shiftkas.title")}
      facts={<PageFacts>{facts.join(" · ")}</PageFacts>}
      marks={
        refreshing || showDemoChip ? (
          <>
            {refreshing ? <RefreshingBadge /> : null}
            {showDemoChip ? <Badge className="px-3 py-1.5 text-text-primary">{t("shiftkas.demo_chip")}</Badge> : null}
          </>
        ) : null
      }
    />
  );
}
