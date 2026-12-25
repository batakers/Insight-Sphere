"use client";

import { CircleDollarSign, ReceiptText, Wallet, type LucideIcon } from "lucide-react";
import { CountUp } from "@/app/components/motion/CountUp";
import { Tip } from "@/app/components/ui/tooltip";
import type { KpiCard as KpiData, KpiId, Lang } from "@/app/lib/laporan-view";
import { MOTION_MS } from "@/app/lib/motion";
import { KpiCard } from "../KpiCard";
import { DeltaChip } from "./DeltaChip";

const ICONS: Record<KpiId, LucideIcon> = {
  revenue: Wallet,
  transactions: ReceiptText,
  average_ticket: CircleDollarSign,
};

export interface LaporanKpiCardsProps {
  cards: KpiData[];
  lang: Lang;
  labels: Record<KpiId, string>;
  /** Formats a card's value: `formatRupiahKpi` for money (same as Beranda), a count otherwise. */
  formatValue: (id: KpiId, value: number) => string;
  /** "Nov", "minggu lalu": the comparison period in one or two words. */
  compareLabel: string;
  /** "vs Nov". */
  versusLabel: string;
  /** Tooltip with the exact comparison window and value. */
  compareTitle: (card: KpiData) => string | undefined;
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
        const main = index === 0;
        return (
          <KpiCard
            key={card.id}
            main={main}
            title={labels[card.id]}
            icon={ICONS[card.id]}
            className={main ? "col-span-2 md:col-span-1" : undefined}
            valueTitle={card.value === null ? undefined : formatValue(card.id, card.value)}
            valueClassName={emptyLine && !main ? "text-text-secondary" : undefined}
            value={
              card.value === null ? (
                "—"
              ) : (
                <CountUp
                  value={card.value}
                  format={(value) => formatValue(card.id, value)}
                  delay={MOTION_MS.base + (index + 1) * MOTION_MS.stagger}
                />
              )
            }
            sub={
              emptyLine ?? staleLine ?? (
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
              )
            }
          />
        );
      })}
    </div>
  );
}
