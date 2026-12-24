"use client";

import dynamic from "next/dynamic";
import { CHART_AXIS_PX } from "@/app/lib/charts";
import { ChartMissing } from "./chart-missing";

/** Recharts comes when a panel opens; its space is reserved below. */
const WindowBarsChart = dynamic(
  () => import("./window-bars-chart").then((module) => module.WindowBarsChart, () => ChartMissing),
  { ssr: false },
);

/** The tallest bar, and the room for its number above it (px). */
const PLOT_PX = 80;
const NUMBER_PX = 20;

export interface WindowBar {
  /** First day of the window, "9 Des". */
  label: string;
  /** The number above the bar. */
  value: string;
  /** Height compared with the tallest bar. */
  percent: number;
  /** What the lime bar is ("Perkiraan"); without it the bar is something that happened. */
  forecast?: string;
}

/** A few bars in a detail panel: the weeks before, and the forecast last. Every number is written above its bar. */
export function WindowBars({ bars }: { bars: WindowBar[] }) {
  return (
    <>
      <ol className="sr-only">
        {bars.map((bar) => (
          <li key={bar.label}>
            {bar.label}: {bar.value} {bar.forecast}
          </li>
        ))}
      </ol>
      <div aria-hidden="true" style={{ height: NUMBER_PX + PLOT_PX + CHART_AXIS_PX }}>
        <WindowBarsChart bars={bars} topPx={NUMBER_PX} />
      </div>
    </>
  );
}
