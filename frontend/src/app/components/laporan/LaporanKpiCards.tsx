"use client";

import { CircleDollarSign, ReceiptText, Wallet, type LucideIcon } from "lucide-react";
import { cn } from "@/app/lib/utils";
import { T } from "@/app/lib/typography";
import type { KpiCard, KpiId, Lang } from "@/app/lib/laporan-view";
import { DeltaChip } from "./DeltaChip";

const ICONS: Record<KpiId, LucideIcon> = {
  revenue: Wallet,
  transactions: ReceiptText,
  average_ticket: CircleDollarSign,
};

export interface LaporanKpiCardsProps {
  cards: KpiCard[];
  lang: Lang;
  labels: Record<KpiId, string>;
  /** Formats a card's value: `formatRupiahKpi` for money (same as Beranda), a count otherwise. */
  formatValue: (id: KpiId, value: number) => string;
  /** "Nov", "minggu lalu": the comparison period in one or two words. */
  compareLabel: string;
  /** "vs Nov". */
  versusLabel: string;
  /** Tooltip with the exact comparison window and value. */
  compareTitle: (card: KpiCard) => string | undefined;
  srUp: string;
  srDown: string;
  /** No sale in any window yet (new store): grey zeros and a short line instead of a delta. */
  emptyLine?: string;
  /** Data is from an earlier load that could not be refreshed: "per 14.12" instead of the delta. */
  staleLine?: string;
}

/**
 * Omzet, Transaksi, Per transaksi. Laba kotor is not shown: the sale does not
 * record the cost of each item (SPEC, R7). On phones Omzet spans the row and
 * the other two sit side by side, so there is no hole in a 2-column grid.
 */
export function LaporanKpiCards({
  cards,
  lang,
  labels,
  formatValue,
  compareLabel,
  versusLabel,
  compareTitle,
  srUp,
  srDown,
  emptyLine,
  staleLine,
}: LaporanKpiCardsProps) {
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
      {cards.map((card, index) => {
        const Icon = ICONS[card.id];
        const value = card.value === null ? "—" : formatValue(card.id, card.value);
        return (
          <section
            key={card.id}
            aria-labelledby={`kpi-${card.id}`}
            className={cn(
              "flex min-w-0 flex-col gap-2.5 rounded-3xl border border-border-panel bg-bg-panel px-4 py-4 sm:px-5",
              index === 0 && "col-span-2 md:col-span-1",
            )}
          >
            <div className="flex items-center justify-between gap-2">
              <h2 id={`kpi-${card.id}`} className={cn(T.small, "m-0 font-medium text-text-strong")}>
                {labels[card.id]}
              </h2>
              <span aria-hidden="true" className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-bg-muted">
                <Icon className="size-4 text-action-ink" strokeWidth={1.7} />
              </span>
            </div>
            <p
              className={cn(
                T.numberKpi,
                // Money is never cut off: a long amount wraps at the space ("Rp" / "146.700"), never "…".
                "m-0 break-words",
                emptyLine ? "text-text-secondary" : "text-text-primary",
              )}
              title={card.value === null ? undefined : formatValue(card.id, card.value)}
            >
              {value}
            </p>
            <p className={cn(T.small, "m-0 flex flex-wrap items-center gap-2 text-text-secondary")}>
              {emptyLine ? (
                emptyLine
              ) : staleLine ? (
                staleLine
              ) : (
                <>
                  <span title={compareTitle(card)}>
                    <DeltaChip
                      delta={card.delta}
                      lang={lang}
                      compareLabel={compareLabel}
                      formatBase={(base) => formatValue(card.id, base)}
                      srUp={srUp}
                      srDown={srDown}
                    />
                  </span>
                  {card.delta.kind !== "tiny" && <span>{versusLabel}</span>}
                </>
              )}
            </p>
          </section>
        );
      })}
    </div>
  );
}
