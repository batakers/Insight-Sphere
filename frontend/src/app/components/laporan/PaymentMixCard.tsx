"use client";

import { cn } from "@/app/lib/utils";
import { T } from "@/app/lib/typography";
import type { PaymentKey, PaymentShare } from "@/app/lib/laporan-view";
import { CardTitle, ReportCard } from "./ReportCard";

/**
 * Charcoal and two greys, each at least 3 : 1 against the card in light and
 * dark mode (checked in tests/ui/laporan-page.test.mjs). Lime is not used:
 * on white it is 1,2 : 1, and SPEC 4.11 keeps lime as a fill behind dark text.
 */
const SEGMENT: Record<PaymentKey, string> = {
  cash: "bg-action-ink",
  qris: "bg-text-secondary",
  other: "bg-chart-compare",
};

export interface PaymentMixCardProps {
  mix: PaymentShare[];
  title: string;
  labels: Record<PaymentKey, string>;
  formatMoney: (value: number) => string;
  /** Tooltip per method ("95 transaksi"). */
  countText: (count: number) => string;
  emptyText: string;
}

/** Metode bayar as one segmented share bar with a legend: name, amount, share. */
export function PaymentMixCard({ mix, title, labels, formatMoney, countText, emptyText }: PaymentMixCardProps) {
  const summary = mix.map((part) => `${labels[part.key]} ${part.shareLabel}`).join(", ");
  return (
    <ReportCard labelledBy="lap-pay-title" className="flex flex-col gap-3.5">
      <CardTitle id="lap-pay-title">{title}</CardTitle>
      {mix.length === 0 ? (
        <p className={cn(T.body, "m-0 text-text-secondary")}>{emptyText}</p>
      ) : (
        <>
          <div role="img" aria-label={summary} className="flex h-2.5 gap-0.5 overflow-hidden rounded-full">
            {mix.map((part) => (
              <span key={part.key} className={SEGMENT[part.key]} style={{ width: `${part.share * 100}%` }} />
            ))}
          </div>
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {mix.map((part) => (
              <li key={part.key} className={cn(T.body, "flex justify-between gap-2")} title={countText(part.count)}>
                <span className="flex items-center text-text-primary">
                  <span aria-hidden="true" className={cn("mr-2 inline-block size-2.5 rounded-xs", SEGMENT[part.key])} />
                  {labels[part.key]}
                </span>
                <span className="tabular-nums text-text-primary">
                  {formatMoney(part.total)} · {part.shareLabel}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </ReportCard>
  );
}
