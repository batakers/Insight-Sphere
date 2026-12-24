"use client";

import { Bar, BarChart, ReferenceLine, XAxis, YAxis, type BarShapeProps, type XAxisTickContentProps } from "recharts";
import type { MotionValue } from "motion/react";
import { ChartContainer } from "@/app/components/ui/chart";
import { ChartBar, useGrowClock, useGrown } from "@/app/components/ui/chart-bar";
import { CHART_AXIS_PX } from "@/app/lib/charts";
import type { BarChartModel, BarLabel } from "@/app/lib/laporan-view";
import { cn } from "@/app/lib/utils";

const BAR_MAX_PX = 26;
/** Least height of the unfinished bar (px). */
const RUNNING_MIN_PX = 4;

interface OmzetBarsProps {
  chart: BarChartModel;
  labels: BarLabel[];
  /** Room above the bars for the "Hari ini" chip. */
  topPx: number;
  active: number | null;
  onSelect: (index: number) => void;
  barText: (index: number) => string;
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
  const grown = useGrown(clock, index, count);

  const bucket = chart.buckets[index];
  if (!bucket || !background) return null;

  // Thin bars (a quarter by day) are almost square, or the cap turns into a dot.
  const corner = count > 40 ? 1 : 7;
  const left = Number(background.x);
  const wide = Number(background.width);
  const top = Number(background.y);
  const tall = Number(background.height);
  const least = bucket.isPartial ? Math.max(bucket.minHeightPx, RUNNING_MIN_PX) : bucket.minHeightPx;
  const size = Math.max(Number(shape.height), least);

  return (
    <g onPointerDown={() => onChoose(index)} className="cursor-pointer">
      <title>{barText(index)}</title>
      <rect x={left} y={top} width={wide} height={tall} fill="transparent" />
      {index === active && (
        <rect x={left - 1} y={top} width={wide + 2} height={tall + 1} rx={6} className="fill-none stroke-border-input" />
      )}
      <ChartBar
        x={Number(shape.x)}
        width={Number(shape.width)}
        base={top + tall}
        height={size}
        look={bucket.isEmpty ? "none" : bucket.isPartial ? "running" : "cap"}
        corner={corner}
        grown={grown}
      />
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

  const clock = useGrowClock(series);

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
