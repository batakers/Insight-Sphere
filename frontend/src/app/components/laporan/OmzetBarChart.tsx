"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "@/app/lib/utils";
import { T } from "@/app/lib/typography";
import { CHART_HEIGHT } from "@/app/lib/charts";
import {
  partialChipPlacement,
  stepSelection,
  type BarChartModel,
  type BarLabel,
} from "@/app/lib/laporan-view";
import { CardTitle, ReportCard } from "./ReportCard";

/** The plot's top padding (`pt-7`): room for the chip above the tallest bar. */
const TOP_ROOM_PX = 28;
const CHIP_GAP_PX = 6;

export interface OmzetBarChartProps {
  chart: BarChartModel;
  labels: BarLabel[];
  title: string;
  /** "Rata-rata Rp 120.000 per hari penuh · puncak Sab 12 Rp 240.000"; null before a finished day has sales. */
  facts: string | null;
  /** "rata-rata Nov Rp 110.000"; null when the previous period had no sales. */
  compareLegend: string | null;
  /** "Hari ini Rp 90.000 · s.d. 14.30": above today's bar, or in the subtitle when it would cover a bar. */
  partialChip: string;
  /** Exact value of one bar ("Sab, 12 Des · Rp 240.000"), for the readout, the slider, and the tooltip. */
  barText: (index: number) => string;
  /** Screen-reader summary of the whole chart. */
  summary: string;
  /** Shown instead of the bars when the period has no sale at all. */
  emptyText: string | null;
  /** One action under the empty text ("Buka kasir"). */
  emptyAction?: ReactNode;
}

/**
 * Omzet per day (per month for a year), SPEC 4.11:
 *   - pale bars (`bg.muted`) with a 3 px charcoal cap, height in proportion,
 *     at least 2 px when the bucket has sales;
 *   - the unfinished bucket dashed and unfilled, its value in a chip just above
 *     it, or in the subtitle when the chip would cover another bar;
 *   - a finished bucket without sales as a short dashed stub, not as nothing;
 *   - the previous period's average as a grey dashed line.
 * Exact values work without hover: the plot is one slider (one tab stop,
 * arrows/Home/End), and tapping a column selects it; the value shows in the
 * readout line and is announced politely.
 */
export function OmzetBarChart({
  chart,
  labels,
  title,
  facts,
  compareLegend,
  partialChip,
  barText,
  summary,
  emptyText,
  emptyAction,
}: OmzetBarChartProps) {
  const count = chart.buckets.length;
  const gap = count > 40 ? "gap-px" : count > 20 ? "gap-0.5 sm:gap-1" : "gap-1 sm:gap-1.5";
  // Thin bars (a quarter by day) keep a small radius, or the cap turns into a dot.
  const top = count > 40 ? "rounded-t-xs" : "rounded-t-sm";

  const [selected, setSelected] = useState<number | null>(null);
  const active = selected !== null && selected < count ? selected : null;

  const plotRef = useRef<HTMLDivElement>(null);
  const chipRef = useRef<HTMLSpanElement>(null);
  const [geometry, setGeometry] = useState({ width: 0, height: 0, chipWidth: 0, chipHeight: 0 });
  useEffect(() => {
    const plot = plotRef.current;
    const chip = chipRef.current;
    if (!plot || !chip) return;
    const observer = new ResizeObserver(() => {
      setGeometry({
        width: plot.clientWidth,
        height: plot.clientHeight,
        chipWidth: chip.offsetWidth,
        chipHeight: chip.offsetHeight,
      });
    });
    observer.observe(plot);
    observer.observe(chip);
    return () => observer.disconnect();
  }, [emptyText]);

  const placement = partialChipPlacement({
    heightsPct: chart.buckets.map((bucket) => bucket.heightPct),
    plotPx: geometry.height,
    topRoomPx: TOP_ROOM_PX,
    columnPx: count ? geometry.width / count : 0,
    chipWidthPx: geometry.chipWidth,
    chipHeightPx: geometry.chipHeight,
    gapPx: CHIP_GAP_PX,
  });
  const lastIndex = count - 1;
  const hasPartial = chart.buckets[lastIndex]?.isPartial ?? false;
  const chipClass = cn(
    T.micro,
    "rounded-full bg-action-ink px-2 py-0.5 whitespace-nowrap text-on-ink tabular-nums",
  );

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const next = stepSelection(active, event.key, count);
    if (next === undefined) return;
    event.preventDefault();
    setSelected(next);
  };

  return (
    <ReportCard labelledBy="lap-chart-title">
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1.5">
        <div className="min-w-0">
          <CardTitle id="lap-chart-title">{title}</CardTitle>
          {facts && <p className={cn(T.small, "m-0 mt-1.5 text-text-strong")}>{facts}</p>}
          {!emptyText && hasPartial && placement === "subtitle" && (
            <p className="m-0 mt-1.5">
              <span className={cn(chipClass, "inline-block")}>{partialChip}</span>
            </p>
          )}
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
        <figure className="m-0 mt-3">
          <figcaption className="sr-only">{summary}</figcaption>
          <p aria-live="polite" className={cn(T.small, "m-0 min-h-5 font-medium tabular-nums text-text-primary")}>
            {active !== null ? barText(active) : ""}
          </p>
          <div
            role="slider"
            tabIndex={0}
            aria-label={title}
            aria-valuemin={0}
            aria-valuemax={Math.max(0, lastIndex)}
            aria-valuenow={active ?? Math.max(0, lastIndex)}
            aria-valuetext={count ? barText(active ?? lastIndex) : ""}
            onKeyDown={onKeyDown}
            className="relative mt-1 box-border rounded-xl pt-7 outline-offset-4 focus-visible:outline-2 focus-visible:outline-focus-ring"
            style={{ height: CHART_HEIGHT.sm }}
          >
            {/* Measures the chip, so it can decide whether it fits above today's bar. */}
            <span ref={chipRef} aria-hidden="true" className={cn(chipClass, "invisible absolute top-0 left-0")}>
              {partialChip}
            </span>
            <div ref={plotRef} aria-hidden="true" className={cn("relative flex h-full items-end touch-pan-y", gap)}>
              {chart.buckets.map((bucket, index) => (
                <div
                  key={bucket.key}
                  title={barText(index)}
                  onPointerDown={() => setSelected(index)}
                  className={cn(
                    "relative flex h-full min-w-0 flex-1 cursor-pointer items-end justify-center rounded-lg",
                    index === active && "ring-1 ring-border-input ring-inset",
                  )}
                >
                  {bucket.isPartial && placement === "above" && (
                    <span
                      className={cn(chipClass, "pointer-events-none absolute right-0 z-10")}
                      style={{ bottom: `calc(${bucket.heightPct}% + ${CHIP_GAP_PX}px)` }}
                    >
                      {partialChip}
                    </span>
                  )}
                  {bucket.isEmpty ? (
                    <span className="block h-1 w-full max-w-6.5 rounded-xs border border-dashed border-chart-compare" />
                  ) : bucket.isPartial ? (
                    <span
                      className={cn("block w-full max-w-6.5 rounded-b-xs border-[1.5px] border-dashed border-text-secondary bg-bg-page", top)}
                      style={{ height: `${bucket.heightPct}%`, minHeight: Math.max(bucket.minHeightPx, 4) }}
                    />
                  ) : (
                    <span
                      className={cn("block w-full max-w-6.5 rounded-b-xs bg-bg-muted shadow-[inset_0_3px_0_var(--ritma-chart-series)]", top)}
                      style={{ height: `${bucket.heightPct}%`, minHeight: bucket.minHeightPx }}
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
        </figure>
      )}
    </ReportCard>
  );
}
