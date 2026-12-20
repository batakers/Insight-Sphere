"use client";

import type { ReactNode } from "react";
import { cn } from "@/app/lib/utils";
import { T } from "@/app/lib/typography";
import { CHART_HEIGHT } from "@/app/lib/charts";
import type { BarChartModel, BarLabel } from "@/app/lib/laporan-view";
import { CardTitle, ReportCard } from "./ReportCard";

export interface OmzetBarChartProps {
  chart: BarChartModel;
  labels: BarLabel[];
  title: string;
  /** "Rata-rata Rp 120 rb per hari penuh · puncak Sab 12 Rp 240 rb"; null before the first full day. */
  facts: string | null;
  /** "rata-rata Nov Rp 110 rb"; null when the previous period had no sales. */
  compareLegend: string | null;
  /** "Hari ini Rp 90 rb · s.d. 14.30": chip above the unfinished bar. */
  partialChip: string;
  /** Exact value per bar for the hover tooltip ("Sab, 12 Des · Rp 240.000"). */
  barTitle: (index: number) => string;
  /** Screen-reader summary of the whole chart. */
  summary: string;
  /** Shown instead of the bars when the period has no sale at all. */
  emptyText: string | null;
  /** One action under the empty text ("Buka kasir"). */
  emptyAction?: ReactNode;
}

/**
 * Omzet per day (per month for a year), SPEC 4.11:
 *   - pale bars (`bg.muted`) with a 3 px charcoal cap, height in proportion;
 *   - the unfinished bucket dashed and unfilled, with its value in a chip;
 *   - a finished bucket without sales as a short dashed stub, not as nothing;
 *   - the previous period's average as a grey dashed line.
 * Bars are plain elements, so the chart fits any width without clipping:
 * columns shrink and the gap tightens when there are many buckets.
 */
export function OmzetBarChart({
  chart,
  labels,
  title,
  facts,
  compareLegend,
  partialChip,
  barTitle,
  summary,
  emptyText,
  emptyAction,
}: OmzetBarChartProps) {
  const count = chart.buckets.length;
  const gap = count > 40 ? "gap-px" : count > 20 ? "gap-0.5 sm:gap-1" : "gap-1 sm:gap-1.5";
  // Thin bars (a quarter by day) keep a small radius, or the cap turns into a dot.
  const top = count > 40 ? "rounded-t-xs" : "rounded-t-sm";

  return (
    <ReportCard labelledBy="lap-chart-title">
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1.5">
        <div className="min-w-0">
          <CardTitle id="lap-chart-title">{title}</CardTitle>
          {facts && <p className={cn(T.small, "m-0 mt-1.5 text-text-strong")}>{facts}</p>}
        </div>
        {compareLegend && (
          <p className={cn(T.caption, "m-0 flex items-center gap-1.5 text-text-strong")}>
            <span aria-hidden="true" className="inline-block w-4.5 border-t-[1.5px] border-dashed border-chart-compare" />
            {compareLegend}
          </p>
        )}
      </div>

      {emptyText ? (
        <div className="mt-6 mb-2 flex flex-wrap items-center gap-3">
          <p className={cn(T.body, "m-0 text-text-secondary")}>{emptyText}</p>
          {emptyAction}
        </div>
      ) : (
        <div role="img" aria-label={summary} className="mt-4">
          <div className="relative box-border pt-7" style={{ height: CHART_HEIGHT.sm }}>
            {/* Above the plot, over the last column, so it never covers a bar. */}
            <span
              aria-hidden="true"
              className={cn(
                T.micro,
                "absolute top-0 right-0 rounded-full bg-action-ink px-2 py-0.5 whitespace-nowrap text-on-ink tabular-nums",
              )}
            >
              {partialChip}
            </span>
            <div aria-hidden="true" className={cn("relative flex h-full items-end touch-pan-y", gap)}>
              {chart.buckets.map((bucket, index) => (
                <div
                  key={bucket.key}
                  title={barTitle(index)}
                  className="relative flex h-full min-w-0 flex-1 items-end justify-center"
                >
                  {bucket.isEmpty ? (
                    <span className="block h-1 w-full max-w-6.5 rounded-xs border border-dashed border-chart-compare" />
                  ) : bucket.isPartial ? (
                    <span
                      className={cn("block w-full max-w-6.5 rounded-b-xs border-[1.5px] border-dashed border-text-secondary bg-bg-page", top)}
                      style={{ height: `${Math.max(bucket.heightPct, 2)}%` }}
                    />
                  ) : (
                    <span
                      className={cn("block w-full max-w-6.5 rounded-b-xs bg-bg-muted shadow-[inset_0_3px_0_var(--ritma-chart-series)]", top)}
                      style={{ height: `${bucket.heightPct}%` }}
                    />
                  )}
                </div>
              ))}
              {chart.compareHeightPct !== null && (
                <span
                  className="pointer-events-none absolute inset-x-0 border-t-[1.5px] border-dashed border-chart-compare"
                  style={{ bottom: `${chart.compareHeightPct}%` }}
                />
              )}
            </div>
          </div>
          <div aria-hidden="true" className={cn("mt-1.5 flex", gap)}>
            {labels.map((label, index) => (
              <span
                key={label.key}
                className={cn(
                  T.micro,
                  "min-w-0 flex-1 text-center font-normal whitespace-nowrap tabular-nums",
                  index === labels.length - 1 ? "font-medium text-text-primary" : "text-text-secondary",
                  label.narrow ? "visible" : "invisible",
                  label.wide ? "md:visible" : "md:invisible",
                )}
              >
                {label.text}
              </span>
            ))}
          </div>
        </div>
      )}
    </ReportCard>
  );
}
