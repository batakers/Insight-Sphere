"use client";

import { RevealBar, RevealRow } from "@/app/components/motion/Reveal";
import { Card, CardContent, CardTitle } from "@/app/components/ui/card";
import { Tip } from "@/app/components/ui/tooltip";
import { cn } from "@/app/lib/utils";
import { T } from "@/app/lib/typography";
import type { TopProductView } from "@/app/lib/laporan-view";

export interface TopProductsCardProps {
  rows: TopProductView[];
  title: string;
  formatMoney: (value: number) => string;
  /** Tooltip per row ("80 terjual"). */
  soldText: (quantity: number) => string;
  emptyText: string;
}

/** Terlaris: rank, name, omzet, and a 3 px bar relative to number 1. */
export function TopProductsCard({ rows, title, formatMoney, soldText, emptyText }: TopProductsCardProps) {
  return (
    <Card aria-labelledby="lap-top-title">
      <CardContent>
        <CardTitle id="lap-top-title">{title}</CardTitle>
      </CardContent>
      {rows.length === 0 ? (
        <p className={cn(T.body, "m-0 mt-3.5 text-text-secondary")}>{emptyText}</p>
      ) : (
        <ol className="m-0 mt-1.5 list-none p-0">
          {rows.map((row) => (
            <Tip key={row.productId} text={soldText(row.quantity)}>
              <RevealRow
                className="flex flex-col gap-1.5 border-b border-border-divider py-2.5 last:border-b-0"
              >
                <span className={cn(T.body, "flex justify-between gap-3")}>
                  <span className="min-w-0 text-text-primary">
                    <span className="mr-2 tabular-nums text-text-secondary">{row.rank}</span>
                    {row.name}
                  </span>
                  <span className="shrink-0 tabular-nums text-text-primary">{formatMoney(row.revenue)}</span>
                </span>
                <span aria-hidden="true" className="block h-[3px] rounded-full bg-chart-track">
                  <RevealBar className="h-[3px] rounded-full bg-chart-series" style={{ width: `${row.widthPct}%` }} />
                </span>
              </RevealRow>
            </Tip>
          ))}
        </ol>
      )}
    </Card>
  );
}
