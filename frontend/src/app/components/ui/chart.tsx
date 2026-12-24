"use client";

import * as React from "react";
import { ResponsiveContainer } from "recharts";

import { cn } from "@/app/lib/utils";

/** Size before the browser has measured the card, so the first drawing is not empty. */
const FIRST_SIZE = { width: 640, height: 200 } as const;

/**
 * Frame for a Recharts chart. Colors are the Ritma tokens (`var(--color-*)` or
 * `fill-*` classes), which change by themselves in dark mode.
 */
function ChartContainer({
  className,
  children,
  ...props
}: Omit<React.ComponentProps<"div">, "children"> & {
  children: React.ComponentProps<typeof ResponsiveContainer>["children"];
}) {
  return (
    <div
      data-slot="chart"
      className={cn("h-full w-full min-w-0 [&_.recharts-surface]:overflow-visible [&_.recharts-surface]:outline-none", className)}
      {...props}
    >
      <ResponsiveContainer initialDimension={FIRST_SIZE}>{children}</ResponsiveContainer>
    </div>
  );
}

export { ChartContainer };
