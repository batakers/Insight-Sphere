"use client";

import { useLayoutEffect } from "react";
import { animate, cubicBezier, useMotionValue, useReducedMotion, useTransform, type MotionValue } from "motion/react";
import * as m from "motion/react-m";
import { EASE_OUT, MOTION_MS } from "@/app/lib/motion";

const CAP_PX = 3;
const STUB_PX = 4;
/** All bars have started growing after this time, however many there are. */
const SWEEP_MS = 700;
const GROW_MS = MOTION_MS.base + SWEEP_MS + MOTION_MS.reveal;
const easeOut = cubicBezier(...EASE_OUT);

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

/**
 * Milliseconds since the bars started growing. Recharts mounts every bar again
 * whenever something changes, so the bars read one shared clock instead of each
 * starting its own animation. Another `series` starts over.
 */
export function useGrowClock(series: string): MotionValue<number> {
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
  return clock;
}

/** How far bar `index` of `count` has grown, 0 to 1. The bars start from left to right. */
export function useGrown(clock: MotionValue<number>, index: number, count: number): MotionValue<number> {
  const start = MOTION_MS.base + index * Math.min(MOTION_MS.stagger, SWEEP_MS / count);
  return useTransform(clock, (now) => easeOut(Math.min(1, Math.max(0, (now - start) / MOTION_MS.reveal))));
}

interface ChartBarProps {
  x: number;
  width: number;
  /** Bottom edge. */
  base: number;
  height: number;
  /** `cap`: pale with a charcoal cap. `running`: not finished yet, dashed. `lime`: the forecast. `none`: a dashed stub. */
  look: "cap" | "running" | "lime" | "none";
  corner?: number;
  grown: MotionValue<number>;
}

/** One bar of a Ritma chart (SPEC 4.11), growing up from its base. */
export function ChartBar({ x, width, base, height, look, corner = 7, grown }: ChartBarProps) {
  const top = base - height;
  return (
    <m.g style={{ scaleY: grown, originY: 1 }}>
      {look === "none" ? (
        <rect
          x={x}
          y={base - STUB_PX}
          width={width}
          height={STUB_PX}
          rx={2}
          strokeDasharray="3 2"
          className="fill-none stroke-chart-compare"
        />
      ) : look === "running" ? (
        <path
          d={barPath(x + 0.75, top + 0.75, Math.max(0, width - 1.5), height - 1.5, corner)}
          strokeWidth={1.5}
          strokeDasharray="4 3"
          className="fill-bg-page stroke-text-secondary"
        />
      ) : height <= 0 ? null : look === "lime" ? (
        <path d={barPath(x, top, width, height, corner)} className="fill-brand-lime" />
      ) : (
        <>
          <path d={barPath(x, top, width, height, corner)} className={height > CAP_PX ? "fill-bg-muted" : "fill-chart-series"} />
          {height > CAP_PX && <path d={capPath(x, top, width, height - CAP_PX, corner)} className="fill-chart-series" />}
        </>
      )}
    </m.g>
  );
}
