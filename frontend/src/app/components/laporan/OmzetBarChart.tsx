"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { Card, CardContent, CardTitle } from "@/app/components/ui/card";
import { ChartMissing } from "@/app/components/ui/chart-missing";
import { cn } from "@/app/lib/utils";
import { T } from "@/app/lib/typography";
import { CHART_AXIS_PX, CHART_HEIGHT } from "@/app/lib/charts";
import {
  partialChipPlacement,
  stepSelection,
  type BarChartModel,
  type BarLabel,
} from "@/app/lib/laporan-view";

/** Recharts comes after the page: the cards and their numbers do not wait for it. Its space is reserved below. */
const OmzetBars = dynamic(
  () => import("./OmzetBars").then((module) => module.OmzetBars, () => ChartMissing),
  { ssr: false },
);

/** Room for the chip above the tallest bar. */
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

  // By its day or month, not by its place: another period has another day in that place.
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const place = chart.buckets.findIndex((bucket) => bucket.key === selectedKey);
  const active = place === -1 ? null : place;
  const select = (index: number | null) => setSelectedKey(index === null ? null : chart.buckets[index].key);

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
        height: plot.clientHeight - TOP_ROOM_PX - CHART_AXIS_PX,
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
    select(next);
  };

  return (
    <Card aria-labelledby="lap-chart-title">
      <CardContent className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1.5">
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
      </CardContent>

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
            className="relative mt-1 rounded-xl outline-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-focus-ring"
          >
            {/* Measures the chip, so it can decide whether it fits above today's bar. */}
            <span ref={chipRef} aria-hidden="true" className={cn(chipClass, "invisible absolute top-0 left-0")}>
              {partialChip}
            </span>
            <div ref={plotRef} aria-hidden="true" className="touch-pan-y" style={{ height: CHART_HEIGHT + CHART_AXIS_PX }}>
              <OmzetBars
                chart={chart}
                labels={labels}
                topPx={TOP_ROOM_PX}
                active={active}
                onSelect={select}
                barText={barText}
              />
            </div>
            {hasPartial && placement === "above" && (
              <span
                aria-hidden="true"
                className={cn(chipClass, "pointer-events-none absolute right-0 animate-in fade-in duration-320")}
                style={{ bottom: CHART_AXIS_PX + (chart.buckets[lastIndex].heightPct / 100) * geometry.height + CHIP_GAP_PX }}
              >
                {partialChip}
              </span>
            )}
          </div>
        </figure>
      )}
    </Card>
  );
}
