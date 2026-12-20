"use client";

import { cn } from "@/app/lib/utils";
import { formatChange, type Delta, type Lang } from "@/app/lib/laporan-view";

/**
 * A comparison with the previous period (SPEC 4.11):
 *   - rise: lime chip "↗ +6,5%" (in a table: plain text)
 *   - flat or small drop: grey "↘ −3,2%"
 *   - drop of 10% or more: red chip
 *   - base under 5 transactions: the base in grey ("Nov Rp 6.000"), no percent
 *   - no base: "—"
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
  /** "card": chips for KPI cards; "inline": quieter text for table cells. */
  variant?: "card" | "inline";
  className?: string;
}

const chip = "inline-flex items-center gap-1 rounded-full px-2 py-0.5 whitespace-nowrap tabular-nums";

export function DeltaChip({
  delta,
  lang,
  compareLabel,
  formatBase,
  srUp,
  srDown,
  variant = "card",
  className,
}: DeltaChipProps) {
  if (delta.kind === "none") {
    return (
      <span className={cn("tabular-nums text-text-secondary", className)}>—</span>
    );
  }

  if (delta.kind === "tiny") {
    return (
      <span
        className={cn(
          variant === "card" ? cn(chip, "bg-bg-muted text-text-strong") : "whitespace-nowrap tabular-nums text-text-secondary",
          className,
        )}
      >
        {compareLabel} {formatBase(delta.base)}
      </span>
    );
  }

  const text = formatChange(delta.change, lang);
  const arrow = delta.tone === "up" ? "↗" : delta.tone === "flat" ? "" : "↘";
  const sr = delta.tone === "up" ? srUp : delta.tone === "flat" ? "" : srDown;

  const tone =
    delta.tone === "drop"
      ? cn(chip, "bg-danger-bg font-medium text-danger-text")
      : variant === "inline"
        ? cn("inline-flex items-center gap-1 whitespace-nowrap tabular-nums", delta.tone === "up" ? "text-text-primary" : "text-text-strong")
        : delta.tone === "up"
          ? cn(chip, "bg-brand-lime text-on-lime")
          : cn(chip, "bg-bg-muted text-text-strong");

  return (
    <span className={cn(tone, className)}>
      {arrow && <span aria-hidden="true">{arrow}</span>}
      {sr && <span className="sr-only">{sr}</span>}
      {text}
    </span>
  );
}
