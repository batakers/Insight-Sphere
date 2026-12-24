"use client";

import { CircleDollarSign, ReceiptText, Wallet, type LucideIcon } from "lucide-react";
import { CountUp } from "@/app/components/motion/CountUp";
import { Card, CardContent } from "@/app/components/ui/card";
import { Tip } from "@/app/components/ui/tooltip";
import { cn } from "@/app/lib/utils";
import { T } from "@/app/lib/typography";
import type { KpiCard, KpiId, Lang } from "@/app/lib/laporan-view";
import { MOTION_MS } from "@/app/lib/motion";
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
 * Omzet is the lime card: the one number the page is opened for.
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
        const main = index === 0;
        return (
          <Card
            key={card.id}
            aria-labelledby={`kpi-${card.id}`}
            tone={main ? "lime" : "plain"}
            className={cn("flex flex-col gap-2.5 py-4 sm:py-4", main && "col-span-2 md:col-span-1")}
          >
            <CardContent className="flex items-center justify-between gap-2">
              <h2 id={`kpi-${card.id}`} className={cn(T.small, "m-0 font-medium", !main && "text-text-strong")}>
                {labels[card.id]}
              </h2>
              <span
                aria-hidden="true"
                className={cn(
                  "flex size-8 shrink-0 items-center justify-center rounded-xl",
                  main ? "bg-on-lime text-brand-lime" : "bg-bg-muted text-action-ink",
                )}
              >
                <Icon className="size-4" strokeWidth={1.7} />
              </span>
            </CardContent>
            <Tip text={card.value === null ? undefined : formatValue(card.id, card.value)}>
              <CardContent
                className={cn(
                  T.numberKpi,
                  // Money is never cut off: a long amount wraps at the space ("Rp" / "146.700"), never "…".
                  "break-words",
                  emptyLine && !main && "text-text-secondary",
                )}
              >
                {card.value === null ? (
                  "—"
                ) : (
                  <CountUp
                    value={card.value}
                    format={(value) => formatValue(card.id, value)}
                    delay={MOTION_MS.base + (index + 1) * MOTION_MS.stagger}
                  />
                )}
              </CardContent>
            </Tip>
            <CardContent className={cn(T.small, "flex flex-wrap items-center gap-2", !main && "text-text-secondary")}>
              {emptyLine ? (
                emptyLine
              ) : staleLine ? (
                staleLine
              ) : (
                <>
                  <Tip text={compareTitle(card)}>
                    <span>
                      <DeltaChip
                        delta={card.delta}
                        lang={lang}
                        compareLabel={compareLabel}
                        formatBase={(base) => formatValue(card.id, base)}
                        srUp={srUp}
                        srDown={srDown}
                        variant={main ? "lime" : "card"}
                      />
                    </span>
                  </Tip>
                  {card.delta.kind !== "tiny" && <span>{versusLabel}</span>}
                </>
              )}
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
