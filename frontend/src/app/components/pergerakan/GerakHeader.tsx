"use client";

import type { Ref } from "react";
import Link from "next/link";
import { ClipboardCheck, Plus } from "lucide-react";
import { useTranslation } from "@/app/i18n";
import { formatFactsDate } from "@/app/lib/beranda-view";
import { formatNumber, formatRupiahJuta } from "@/app/lib/format";
import type { StockMovementSource } from "@/app/lib/inventory-client";
import { GERAK } from "@/app/lib/pergerakan-ui";
import type { GerakFacts } from "@/app/lib/pergerakan-view";

interface GerakHeaderProps {
  /** The WIB day on screen (YYYY-MM-DD). */
  day: string;
  source: StockMovementSource;
  /** null while loading or without data: never zeros. */
  facts: GerakFacts | null;
  /** Active search and branch, because the numbers follow them. */
  filterSummary: string | null;
  showDemoChip: boolean;
  refreshing: boolean;
  /** Sample data and accounts without a branch cannot record. */
  canRecord: boolean;
  recording: boolean;
  onRecord: () => void;
  recordButtonRef: Ref<HTMLButtonElement>;
}

/** Title and one facts line: "Jumat, 18 Des · 12 catatan · masuk Rp 2,46 jt · pemakaian Rp 568.000 · rusak Rp 225.300". */
export function GerakHeader({
  day,
  source,
  facts,
  filterSummary,
  showDemoChip,
  refreshing,
  canRecord,
  recording,
  onRecord,
  recordButtonRef,
}: GerakHeaderProps) {
  const { t, lang } = useTranslation();

  const parts = [formatFactsDate(`${day}T12:00:00+07:00`, lang)];
  if (facts && facts.count > 0) {
    if (filterSummary) parts.push(filterSummary);
    const count = { count: formatNumber(facts.count) };
    if (source === "cashier") {
      parts.push(t(facts.count === 1 ? "gerak.facts.sales_one" : "gerak.facts.sales", count));
    } else {
      parts.push(t(facts.count === 1 ? "gerak.facts.count_one" : "gerak.facts.count", count));
      if (facts.inValue > 0) parts.push(t("gerak.facts.in", { amount: formatRupiahJuta(facts.inValue) }));
      if (facts.outValue > 0) parts.push(t("gerak.facts.out", { amount: formatRupiahJuta(facts.outValue) }));
      if (facts.wasteValue > 0) parts.push(t("gerak.facts.waste", { amount: formatRupiahJuta(facts.wasteValue) }));
    }
  }

  return (
    <div className={GERAK.header}>
      <div className="min-w-0">
        <h1 className={GERAK.title}>{t("gerak.title")}</h1>
        <p className={GERAK.facts}>{parts.join(" · ")}</p>
      </div>
      <div className={GERAK.headerTools}>
        {refreshing ? (
          <span role="status" className={GERAK.refreshing}>
            <span aria-hidden="true" className={GERAK.refreshingDot} />
            {t("gerak.refreshing")}
          </span>
        ) : null}
        {showDemoChip ? <span className={GERAK.chip}>{t("gerak.demo_chip")}</span> : null}
        {canRecord ? (
          <>
            <Link href="/pergerakan-stok/opname" className={GERAK.outlineButton}>
              <ClipboardCheck className="size-4" aria-hidden="true" />
              {t("opname.open")}
            </Link>
            <button
              ref={recordButtonRef}
              type="button"
              onClick={onRecord}
              aria-expanded={recording}
              className={GERAK.outlineButton}
            >
              <Plus className="size-4" aria-hidden="true" />
              {t("gerak.record")}
            </button>
          </>
        ) : null}
      </div>
    </div>
  );
}
