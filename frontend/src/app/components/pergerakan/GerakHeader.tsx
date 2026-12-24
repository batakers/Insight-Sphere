"use client";

import type { Ref } from "react";
import Link from "next/link";
import { ClipboardCheck, Plus } from "lucide-react";
import { RevealTitle } from "@/app/components/motion/Reveal";
import { Badge } from "@/app/components/ui/badge";
import { Button } from "@/app/components/ui/button";
import { useTranslation } from "@/app/i18n";
import { formatFactsDate } from "@/app/lib/beranda-view";
import { formatNumber, formatRupiahJuta } from "@/app/lib/format";
import type { StockMovementSource } from "@/app/lib/inventory-client";
import { GERAK } from "@/app/lib/pergerakan-ui";
import type { GerakFacts } from "@/app/lib/pergerakan-view";
import { RefreshingBadge } from "../Notes";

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
        <RevealTitle text={t("gerak.title")} className={GERAK.title} />
        <p className={GERAK.facts}>{parts.join(" · ")}</p>
      </div>
      <div className={GERAK.headerTools}>
        {refreshing ? <RefreshingBadge /> : null}
        {showDemoChip ? <Badge className="px-3 py-1.5 text-text-primary">{t("gerak.demo_chip")}</Badge> : null}
        {canRecord ? (
          <>
            <Button asChild variant="outline">
              <Link href="/pergerakan-stok/opname">
                <ClipboardCheck aria-hidden="true" />
                {t("opname.open")}
              </Link>
            </Button>
            <Button ref={recordButtonRef} variant="outline" onClick={onRecord} aria-expanded={recording}>
              <Plus aria-hidden="true" />
              {t("gerak.record")}
            </Button>
          </>
        ) : null}
      </div>
    </div>
  );
}
