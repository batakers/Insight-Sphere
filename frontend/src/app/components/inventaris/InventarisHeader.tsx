"use client";

import { useId, useState, type RefObject } from "react";
import Link from "next/link";
import { Download, Plus, Upload } from "lucide-react";
import { RevealTitle } from "@/app/components/motion/Reveal";
import { Badge } from "@/app/components/ui/badge";
import { Button } from "@/app/components/ui/button";
import { Skeleton } from "@/app/components/ui/skeleton";
import { Tip } from "@/app/components/ui/tooltip";
import { useTranslation } from "@/app/i18n";
import { formatNumber, formatRupiahJuta } from "@/app/lib/format";
import { INVENTARIS } from "@/app/lib/inventaris-ui";
import type { InventarisView } from "@/app/lib/inventaris-view";
import { RefreshingBadge } from "../Notes";

interface InventarisHeaderProps {
  /** null while loading or without data: never zeros. */
  counts: InventarisView["counts"] | null;
  stockValue: InventarisView["stockValue"] | null;
  /** The first answer is still coming: a grey block stands in for the facts line. */
  factsPending: boolean;
  showDemoChip: boolean;
  refreshing: boolean;
  /** Not with sample data, and not for an account without a branch. */
  canAdd: boolean;
  adding: boolean;
  onAdd: () => void;
  addButtonRef: RefObject<HTMLButtonElement | null>;
  exporting: boolean;
  onExport: () => void;
}

/**
 * Title and one facts line (SPEC 4.11): products, categories, and the stock
 * value at cost. The value shows only when cost prices are filled in; when
 * only some products have one, the line says how many (rule in SPEC R8).
 * The Layanan count is not shown until its stage (SPEC 4.10).
 */
export function InventarisHeader({
  counts,
  stockValue,
  factsPending,
  showDemoChip,
  refreshing,
  canAdd,
  adding,
  onAdd,
  addButtonRef,
  exporting,
  onExport,
}: InventarisHeaderProps) {
  const { t } = useTranslation();
  const tipId = useId();
  // The partial-value note opens on tap or keyboard too; `title` alone only works with a mouse.
  const [showTip, setShowTip] = useState(false);

  const facts: { text: string; tip?: string }[] = [];
  if (counts) {
    facts.push({
      text: t(counts.products === 1 ? "inventaris.facts.products_one" : "inventaris.facts.products", {
        count: formatNumber(counts.products),
      }),
    });
    if (counts.categories > 0) {
      facts.push({
        text: t(counts.categories === 1 ? "inventaris.facts.categories_one" : "inventaris.facts.categories", {
          count: formatNumber(counts.categories),
        }),
      });
    }
  }
  if (stockValue?.kind === "full") {
    facts.push({ text: t("inventaris.facts.value_full", { value: formatRupiahJuta(stockValue.value) }) });
  } else if (stockValue?.kind === "partial") {
    facts.push({
      text: t("inventaris.facts.value_partial", {
        value: formatRupiahJuta(stockValue.value),
        covered: formatNumber(stockValue.covered),
        stocked: formatNumber(stockValue.stocked),
      }),
      tip: t("inventaris.facts.value_partial_tip"),
    });
  }

  return (
    <div className={INVENTARIS.header}>
      <div className="min-w-0">
        <RevealTitle text={t("inventaris.title")} className={INVENTARIS.title} />
        {facts.length > 0 ? (
          <>
            <p className={INVENTARIS.facts}>
              {facts.map((fact, index) => (
                <span key={fact.text}>
                  {index > 0 ? " · " : null}
                  {fact.tip ? (
                    <Tip text={fact.tip}>
                      <button
                        type="button"
                        aria-expanded={showTip}
                        aria-controls={tipId}
                        onClick={() => setShowTip((open) => !open)}
                        className={INVENTARIS.factsPartial}
                      >
                        {fact.text}
                      </button>
                    </Tip>
                  ) : (
                    fact.text
                  )}
                </span>
              ))}
            </p>
            {stockValue?.kind === "partial" ? (
              <p id={tipId} hidden={!showTip} className={INVENTARIS.factsTip}>
                {t("inventaris.facts.value_partial_tip")}
              </p>
            ) : null}
          </>
        ) : factsPending ? (
          <Skeleton aria-hidden="true" className="appear-late mt-2 h-4 w-56" />
        ) : null}
      </div>
      {refreshing || showDemoChip || canAdd ? (
        <div className={INVENTARIS.headerTools}>
          {refreshing ? <RefreshingBadge /> : null}
          {showDemoChip ? <Badge className="px-3 py-1.5 text-text-primary">{t("inventaris.demo_chip")}</Badge> : null}
          {canAdd ? (
            <>
              <Button variant="outline" disabled={exporting} onClick={onExport}>
                <Download aria-hidden="true" />
                {t(exporting ? "inventaris.exporting" : "inventaris.export")}
              </Button>
              <Button asChild variant="outline">
                <Link href="/inventaris/impor">
                  <Upload aria-hidden="true" />
                  {t("impor.open")}
                </Link>
              </Button>
              <Button ref={addButtonRef} variant="outline" onClick={onAdd} aria-expanded={adding}>
                <Plus aria-hidden="true" />
                {t("inventaris.new")}
              </Button>
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
