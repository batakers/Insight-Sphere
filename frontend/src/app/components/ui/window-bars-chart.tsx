"use client";

import { Bar, BarChart, XAxis, YAxis, type BarShapeProps, type XAxisTickContentProps } from "recharts";
import type { MotionValue } from "motion/react";
import * as m from "motion/react-m";
import { CHART_AXIS_PX } from "@/app/lib/charts";
import { ChartContainer } from "./chart";
import { ChartBar, useGrowClock, useGrown } from "./chart-bar";
import type { WindowBar } from "./window-bars";

const NUMBER_GAP_PX = 6;

/** One window. Recharts copies this element for every bar and adds the sizes. */
function Column({ bars, clock, ...shape }: { bars: WindowBar[]; clock: MotionValue<number> } & Partial<BarShapeProps>) {
  const { index = 0, background } = shape;
  const grown = useGrown(clock, index, bars.length);
  const bar = bars[index];
  if (!bar || !background) return null;

  const x = Number(shape.x);
  const width = Number(shape.width);
  const height = Number(shape.height);
  const base = Number(background.y) + Number(background.height);
  return (
    <g>
      <ChartBar
        x={x}
        width={width}
        base={base}
        height={height}
        look={bar.percent === 0 ? "none" : bar.forecast ? "lime" : "cap"}
        grown={grown}
      />
      <m.text
        x={x + width / 2}
        y={base - height - NUMBER_GAP_PX}
        textAnchor="middle"
        className="fill-text-primary text-caption tabular-nums"
        style={{ opacity: grown }}
      >
        {bar.value}
      </m.text>
    </g>
  );
}

function WindowLabel({ bars, x, y, index = 0 }: { bars: WindowBar[] } & Partial<XAxisTickContentProps>) {
  return (
    <text x={x} y={Number(y) + 12} textAnchor="middle" className="fill-text-secondary text-caption tabular-nums">
      {bars[index]?.label}
    </text>
  );
}

export function WindowBarsChart({ bars, topPx }: { bars: WindowBar[]; topPx: number }) {
  const clock = useGrowClock(bars[0]?.label ?? "");
  return (
    <ChartContainer>
      <BarChart data={bars} margin={{ top: topPx, right: 0, bottom: 0, left: 0 }} barCategoryGap={6} accessibilityLayer={false}>
        <YAxis hide domain={[0, 100]} />
        <XAxis dataKey="label" axisLine={false} tickLine={false} height={CHART_AXIS_PX} interval={0} tick={<WindowLabel bars={bars} />} />
        <Bar dataKey="percent" isAnimationActive={false} shape={<Column bars={bars} clock={clock} />} />
      </BarChart>
    </ChartContainer>
  );
}
