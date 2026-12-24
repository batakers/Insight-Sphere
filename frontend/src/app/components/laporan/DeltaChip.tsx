"use client";

import { Badge } from "@/app/components/ui/badge";
import { cn } from "@/app/lib/utils";
import { formatChange, type Delta, type Lang } from "@/app/lib/laporan-view";

/**
 * A comparison with the previous period (SPEC 4.11):
 *   - rise: lime chip "↗ +6,5%" (in a table: plain text)
 *   - flat or small drop: grey "↘ −3,2%"
 *   - drop of 10% or more: red chip
 *   - base under 5 transactions: the base in grey ("Nov Rp 6.000"), no percent
 *   - no base: "—"
 *   - on a lime card: charcoal for a rise, a light grey wash for the rest
 * Arrows are decoration; the screen reader hears "naik/turun".
 */
export interface DeltaChipProps {
  delta: Delta;
  lang: Lang;
  /** Short name of the comparison period ("Nov", "minggu lalu"). */
  compareLabel: string;
  /** The base, formatted (used by the tiny rule). */
  formatBase: (value: number) => string;
  /** Words for the screen reader. */
  srUp: string;
  srDown: string;
  /** "card": chips for KPI cards; "lime": the same on the lime card; "inline": quieter text for table cells. */
  variant?: "card" | "lime" | "inline";
}

const inline = "inline-flex items-center gap-1 whitespace-nowrap tabular-nums";

export function DeltaChip({
  delta,
  lang,
  compareLabel,
  formatBase,
  srUp,
  srDown,
  variant = "card",
}: DeltaChipProps) {
  const quiet = variant === "lime" ? "onLimeQuiet" : "muted";
  if (delta.kind === "none") {
    return <span className={cn("tabular-nums", variant !== "lime" && "text-text-secondary")}>—</span>;
  }

  if (delta.kind === "tiny") {
    const base = `${compareLabel} ${formatBase(delta.base)}`;
    return variant === "inline" ? (
      <span className="whitespace-nowrap tabular-nums text-text-secondary">{base}</span>
    ) : (
      <Badge variant={quiet}>{base}</Badge>
    );
  }

  const text = formatChange(delta.change, lang);
  const arrow = delta.tone === "up" ? "↗" : delta.tone === "flat" ? "" : "↘";
  const sr = delta.tone === "up" ? srUp : delta.tone === "flat" ? "" : srDown;

  const content = (
    <>
      {arrow && <span aria-hidden="true">{arrow}</span>}
      {sr && <span className="sr-only">{sr}</span>}
      {text}
    </>
  );

  if (delta.tone === "drop") return <Badge variant="danger">{content}</Badge>;
  if (variant === "inline") {
    return <span className={cn(inline, delta.tone === "up" ? "text-text-primary" : "text-text-strong")}>{content}</span>;
  }
  if (delta.tone === "up") return <Badge variant={variant === "lime" ? "onLime" : "lime"}>{content}</Badge>;
  return <Badge variant={quiet}>{content}</Badge>;
}
