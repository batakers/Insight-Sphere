"use client";

import { RevealBar } from "@/app/components/motion/Reveal";
import { Card, CardContent, CardTitle } from "@/app/components/ui/card";
import { Tip } from "@/app/components/ui/tooltip";
import { cn } from "@/app/lib/utils";
import { T } from "@/app/lib/typography";
import type { MixShare, PaymentKey, ServiceKey } from "@/app/lib/laporan-view";

/**
 * Charcoal and two greys, each at least 3 : 1 against the card in light and
 * dark mode (checked in tests/ui/laporan-page.test.mjs). Lime is not used:
 * on white it is 1,2 : 1, and SPEC 4.11 keeps lime as a fill behind dark text.
 */
const SEGMENT: Record<PaymentKey | ServiceKey, string> = {
  cash: "bg-action-ink",
  qris: "bg-text-secondary",
  other: "bg-chart-compare",
  services: "bg-action-ink",
  goods: "bg-text-secondary",
};

export interface MixCardProps<Key extends PaymentKey | ServiceKey> {
  /** id of the title; unique on the page. */
  titleId: string;
  mix: MixShare<Key>[];
  title: string;
  labels: Record<Key, string>;
  formatMoney: (value: number) => string;
  /** Tooltip per part ("95 transaksi"), when the part has a count. */
  countText?: (count: number) => string;
  emptyText: string;
}

/** Metode bayar or Layanan dan barang: one segmented share bar with a legend: name, amount, share. */
export function MixCard<Key extends PaymentKey | ServiceKey>({
  titleId,
  mix,
  title,
  labels,
  formatMoney,
  countText,
  emptyText,
}: MixCardProps<Key>) {
  const summary = mix.map((part) => `${labels[part.key]} ${part.shareLabel}`).join(", ");
  return (
    <Card aria-labelledby={titleId}>
      <CardContent className="flex flex-col gap-3.5">
        <CardTitle id={titleId}>{title}</CardTitle>
        {mix.length === 0 ? (
          <p className={cn(T.body, "m-0 text-text-secondary")}>{emptyText}</p>
        ) : (
          <>
            <RevealBar role="img" aria-label={summary} className="flex h-2.5 gap-0.5 overflow-hidden rounded-full">
              {mix.map((part) => (
                <span key={part.key} className={SEGMENT[part.key]} style={{ width: `${part.share * 100}%` }} />
              ))}
            </RevealBar>
            <ul className="m-0 flex list-none flex-col gap-2 p-0">
              {mix.map((part) => (
                <Tip key={part.key} text={part.count === undefined ? undefined : countText?.(part.count)}>
                  <li
                    className={cn(T.body, "flex justify-between gap-2")}
                  >
                    <span className="flex items-center text-text-primary">
                      <span aria-hidden="true" className={cn("mr-2 inline-block size-2.5 rounded-xs", SEGMENT[part.key])} />
                      {labels[part.key]}
                    </span>
                    <span className="tabular-nums text-text-primary">
                      {formatMoney(part.total)} · {part.shareLabel}
                    </span>
                  </li>
                </Tip>
              ))}
            </ul>
          </>
        )}
      </CardContent>
    </Card>
  );
}
