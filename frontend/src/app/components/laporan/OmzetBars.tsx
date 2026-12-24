"use client";

import { useLayoutEffect } from "react";
import { Bar, BarChart, ReferenceLine, XAxis, YAxis, type BarShapeProps, type XAxisTickContentProps } from "recharts";
import { animate, cubicBezier, useMotionValue, useReducedMotion, useTransform, type MotionValue } from "motion/react";
import * as m from "motion/react-m";
import { ChartContainer } from "@/app/components/ui/chart";
import { CHART_AXIS_PX } from "@/app/lib/charts";
import type { BarChartModel, BarLabel } from "@/app/lib/laporan-view";
import { EASE_OUT, MOTION_MS } from "@/app/lib/motion";
import { cn } from "@/app/lib/utils";

const BAR_MAX_PX = 26;
const CAP_PX = 3;
const STUB_PX = 4;
/** All bars have started growing after this time, however many there are. */
const SWEEP_MS = 700;
const GROW_MS = MOTION_MS.base + SWEEP_MS + MOTION_MS.reveal;
const easeOut = cubicBezier(...EASE_OUT);

interface OmzetBarsProps {
  chart: BarChartModel;
  labels: BarLabel[];
  /** Room above the bars for the "Hari ini" chip. */
  topPx: number;
  active: number | null;
  onSelect: (index: number) => void;
  barText: (index: number) => string;
}

/** A bar with rounded top corners. */
function barPath(x: number, y: number, width: number, height: number, corner: number) {
  const r = Math.min(corner, width / 2, height);
  return `M${x},${y + height}V${y + r}Q${x},${y} ${x + r},${y}H${x + width - r}Q${x + width},${y} ${x + width},${y + r}V${y + height}Z`;
}

/** The charcoal cap: the bar's top edge, drawn twice, `CAP_PX` apart. */
function capPath(x: number, y: number, width: number, height: number, corner: number) {
  const r = Math.min(corner, width / 2, height);
  const right = x + width;
  const under = y + CAP_PX;
  return (
    `M${x},${y + r}Q${x},${y} ${x + r},${y}H${right - r}Q${right},${y} ${right},${y + r}V${under + r}` +
    `Q${right},${under} ${right - r},${under}H${x + r}Q${x},${under} ${x},${under + r}Z`
  );
}

interface ColumnProps extends Omit<OmzetBarsProps, "labels" | "topPx" | "onSelect"> {
  onChoose: (index: number) => void;
  /** Milliseconds since the chart started growing. */
  clock: MotionValue<number>;
}

/** One day or month. Recharts copies this element for every bar and adds the sizes. */
function Column({ chart, active, onChoose, barText, clock, ...shape }: ColumnProps & Partial<BarShapeProps>) {
  const { index = 0, background } = shape;
  const count = chart.buckets.length;
  const start = MOTION_MS.base + index * Math.min(MOTION_MS.stagger, SWEEP_MS / count);
  const grown = useTransform(clock, (now) => easeOut(Math.min(1, Math.max(0, (now - start) / MOTION_MS.reveal))));

  const bucket = chart.buckets[index];
  if (!bucket || !background) return null;

  // Thin bars (a quarter by day) are almost square, or the cap turns into a dot.
  const corner = count > 40 ? 1 : 7;
  const left = Number(background.x);
  const wide = Number(background.width);
  const top = Number(background.y);
  const tall = Number(background.height);
  const base = top + tall;
  const least = bucket.isPartial ? Math.max(bucket.minHeightPx, STUB_PX) : bucket.minHeightPx;
  const size = Math.max(Number(shape.height), least);
  const barLeft = Number(shape.x);
  const barWidth = Number(shape.width);

  return (
    <g onPointerDown={() => onChoose(index)} className="cursor-pointer">
      <title>{barText(index)}</title>
      <rect x={left} y={top} width={wide} height={tall} fill="transparent" />
      {index === active && (
        <rect x={left - 1} y={top} width={wide + 2} height={tall + 1} rx={6} className="fill-none stroke-border-input" />
      )}
      <m.g style={{ scaleY: grown, originY: 1 }}>
        {bucket.isEmpty ? (
          <rect
            x={barLeft}
            y={base - STUB_PX}
            width={barWidth}
            height={STUB_PX}
            rx={2}
            strokeDasharray="3 2"
            className="fill-none stroke-chart-compare"
          />
        ) : bucket.isPartial ? (
          <path
            d={barPath(barLeft + 0.75, base - size + 0.75, Math.max(0, barWidth - 1.5), size - 1.5, corner)}
            strokeWidth={1.5}
            strokeDasharray="4 3"
            className="fill-bg-page stroke-text-secondary"
          />
        ) : size > 0 ? (
          <>
            <path
              d={barPath(barLeft, base - size, barWidth, size, corner)}
              className={size > CAP_PX ? "fill-bg-muted" : "fill-chart-series"}
            />
            {size > CAP_PX && (
              <path d={capPath(barLeft, base - size, barWidth, size - CAP_PX, corner)} className="fill-chart-series" />
            )}
          </>
        ) : null}
      </m.g>
    </g>
  );
}

function DateLabel({ labels, x, y, index = 0 }: { labels: BarLabel[] } & Partial<XAxisTickContentProps>) {
  const label = labels[index];
  if (!label) return null;
  return (
    <text
      x={x}
      y={Number(y) + 12}
      textAnchor="middle"
      className={cn(
        "text-micro tabular-nums",
        index === labels.length - 1 ? "fill-text-primary font-medium" : "fill-text-secondary font-normal",
        label.narrow ? "visible" : "invisible",
        label.wide ? "md:visible" : "md:invisible",
      )}
    >
      {label.text}
    </text>
  );
}

/** The drawing of `OmzetBarChart`; every rule about the numbers stays in `lib/laporan-view.ts`. */
export function OmzetBars({ chart, labels, topPx, active, onSelect, barText }: OmzetBarsProps) {
  const count = chart.buckets.length;
  /** Another period starts over; the refresh every minute does not. */
  const series = `${chart.unit}-${chart.buckets[0]?.key}-${count}`;

  // Recharts mounts every bar again whenever something changes, so the bars
  // read one shared clock instead of each starting its own animation.
  const calm = useReducedMotion();
  const clock = useMotionValue(calm ? GROW_MS : 0);
  useLayoutEffect(() => {
    if (calm) {
      clock.set(GROW_MS);
      return;
    }
    clock.set(0);
    const run = animate(clock, GROW_MS, { duration: GROW_MS / 1000, ease: "linear" });
    return () => run.stop();
  }, [calm, clock, series]);

  return (
    <ChartContainer>
      <BarChart
        data={chart.buckets}
        margin={{ top: topPx, right: 0, bottom: 0, left: 0 }}
        barCategoryGap={count > 40 ? 1 : count > 20 ? "12%" : "16%"}
        // The slider around the chart handles the keyboard and the screen reader.
        accessibilityLayer={false}
      >
        <YAxis hide domain={[0, 100]} allowDataOverflow />
        <XAxis dataKey="key" axisLine={false} tickLine={false} height={CHART_AXIS_PX} interval={0} tick={<DateLabel labels={labels} />} />
        <Bar
          dataKey="heightPct"
          maxBarSize={BAR_MAX_PX}
          isAnimationActive={false}
          shape={<Column chart={chart} active={active} onChoose={onSelect} barText={barText} clock={clock} />}
        />
        {chart.compareHeightPct !== null && (
          <ReferenceLine
            y={chart.compareHeightPct}
            strokeDasharray="4 3"
            strokeWidth={1.5}
            className="[&_line]:stroke-chart-compare"
          />
        )}
      </BarChart>
    </ChartContainer>
  );
}
