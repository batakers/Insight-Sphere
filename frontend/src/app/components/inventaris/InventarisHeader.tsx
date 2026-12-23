"use client";

import { useId, useState, type RefObject } from "react";
import Link from "next/link";
import { Download, Plus, Upload } from "lucide-react";
import { useTranslation } from "@/app/i18n";
import { formatNumber, formatRupiahJuta } from "@/app/lib/format";
import { INVENTARIS } from "@/app/lib/inventaris-ui";
import type { InventarisView } from "@/app/lib/inventaris-view";
import { cn } from "@/app/lib/utils";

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
        <h1 className={INVENTARIS.title}>{t("inventaris.title")}</h1>
        {facts.length > 0 ? (
          <>
            <p className={INVENTARIS.facts}>
              {facts.map((fact, index) => (
                <span key={fact.text}>
                  {index > 0 ? " · " : null}
                  {fact.tip ? (
                    <button
                      type="button"
                      title={fact.tip}
                      aria-expanded={showTip}
                      aria-controls={tipId}
                      onClick={() => setShowTip((open) => !open)}
                      className={INVENTARIS.factsPartial}
                    >
                      {fact.text}
                    </button>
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
          <span aria-hidden="true" className={cn(INVENTARIS.skeletonBlock, "mt-2 h-4 w-56")} />
        ) : null}
      </div>
      {refreshing || showDemoChip || canAdd ? (
        <div className={INVENTARIS.headerTools}>
          {refreshing ? (
            <span role="status" className={INVENTARIS.refreshing}>
              <span aria-hidden="true" className={INVENTARIS.refreshingDot} />
              {t("inventaris.refreshing")}
            </span>
          ) : null}
          {showDemoChip ? <span className={INVENTARIS.chip}>{t("inventaris.demo_chip")}</span> : null}
          {canAdd ? (
            <>
              <button type="button" disabled={exporting} onClick={onExport} className={INVENTARIS.outlineButton}>
                <Download className="size-4" aria-hidden="true" />
                {t(exporting ? "inventaris.exporting" : "inventaris.export")}
              </button>
              <Link href="/inventaris/impor" className={INVENTARIS.outlineButton}>
                <Upload className="size-4" aria-hidden="true" />
                {t("impor.open")}
              </Link>
              <button
                ref={addButtonRef}
                type="button"
                onClick={onAdd}
                aria-expanded={adding}
                className={INVENTARIS.outlineButton}
              >
                <Plus className="size-4" aria-hidden="true" />
                {t("inventaris.new")}
              </button>
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
