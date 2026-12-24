"use client";

import { Bar, BarChart, usePlotArea, XAxis, YAxis, type BarShapeProps, type XAxisTickContentProps } from "recharts";
import type { MotionValue } from "motion/react";
import * as m from "motion/react-m";
import { ChartContainer } from "@/app/components/ui/chart";
import { ChartBar, useGrowClock, useGrown } from "@/app/components/ui/chart-bar";
import type { HourBar } from "@/app/lib/beranda-view";
import { CHART_AXIS_PX } from "@/app/lib/charts";
import { cn } from "@/app/lib/utils";

const BAR_MAX_PX = 34;
/** Least height of an hour with sales (px). */
const BAR_MIN_PX = 3;

interface HourlyBarsProps {
  bars: HourBar[];
  /** Every hour on the axis; the ones after the last bar are still to come. */
  hours: number[];
  currentHour: number;
  /** Room above the tallest bar for the "Berjalan" chip. */
  topPx: number;
  hourLabel: (hour: number) => string;
  /** "10.00 Rp 1,2 jt": the exact value of one bar, on hover. */
  barText: (bar: HourBar) => string;
}

interface ColumnProps extends Pick<HourlyBarsProps, "bars" | "hours" | "barText"> {
  clock: MotionValue<number>;
}

/** One hour: today's bar, and yesterday as a dashed line across the whole column. Recharts copies this element for every hour. */
function Column({ bars, hours, barText, clock, ...shape }: ColumnProps & Partial<BarShapeProps>) {
  const { index = 0 } = shape;
  const plot = usePlotArea();
  const grown = useGrown(clock, index, hours.length);
  const bar = bars[index];
  if (!bar || !plot) return null;

  const base = plot.y + plot.height;
  const band = plot.width / hours.length;
  const left = plot.x + index * band;
  const yesterday = base - (bar.yesterdayPct / 100) * plot.height;
  return (
    <g>
      <title>{barText(bar)}</title>
      <rect x={left} y={plot.y} width={band} height={plot.height} fill="transparent" />
      <ChartBar
        x={Number(shape.x)}
        width={Number(shape.width)}
        base={base}
        height={Math.max(Number(shape.height), bar.revenue > 0 ? BAR_MIN_PX : 0)}
        look={bar.isPartial && bar.revenue > 0 ? "running" : "cap"}
        grown={grown}
      />
      {bar.yesterdayRevenue > 0 && (
        <m.line
          x1={left}
          x2={left + band}
          y1={yesterday}
          y2={yesterday}
          strokeWidth={2}
          strokeDasharray="5 3"
          className="stroke-chart-compare"
          style={{ opacity: grown }}
        />
      )}
    </g>
  );
}

function HourLabel({
  hours,
  currentHour,
  hourLabel,
  x,
  y,
  index = 0,
}: Pick<HourlyBarsProps, "hours" | "currentHour" | "hourLabel"> & Partial<XAxisTickContentProps>) {
  const now = hours[index] === currentHour;
  return (
    <text
      x={x}
      y={Number(y) + 12}
      textAnchor="middle"
      className={cn("text-micro tabular-nums", now ? "fill-text-primary font-medium" : "fill-text-secondary font-normal")}
    >
      {hourLabel(hours[index])}
    </text>
  );
}

/** The drawing of `HourlyRevenueCard`; every rule about the numbers stays in `lib/beranda-view.ts`. */
export function HourlyBars({ bars, hours, currentHour, topPx, hourLabel, barText }: HourlyBarsProps) {
  // The refresh every minute only changes the heights; it does not start the bars again.
  const clock = useGrowClock("today");
  return (
    <ChartContainer>
      <BarChart
        data={hours.map((hour, index) => ({ hour, height: bars[index]?.heightPct ?? 0 }))}
        margin={{ top: topPx, right: 0, bottom: 0, left: 0 }}
        barCategoryGap="12%"
        // The card says every value in one sentence to the screen reader.
        accessibilityLayer={false}
      >
        <YAxis hide domain={[0, 100]} />
        <XAxis
          dataKey="hour"
          axisLine={false}
          tickLine={false}
          height={CHART_AXIS_PX}
          interval={0}
          tick={<HourLabel hours={hours} currentHour={currentHour} hourLabel={hourLabel} />}
        />
        <Bar
          dataKey="height"
          maxBarSize={BAR_MAX_PX}
          isAnimationActive={false}
          shape={<Column bars={bars} hours={hours} barText={barText} clock={clock} />}
        />
      </BarChart>
    </ChartContainer>
  );
}
