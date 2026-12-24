"use client";

import { Skeleton } from "@/app/components/ui/skeleton";
import { R } from "@/app/lib/radii";
import { CHART_HEIGHT } from "@/app/lib/charts";
import { cn } from "@/app/lib/utils";

const BAR_HEIGHTS = ["36%", "58%", "44%", "72%", "64%", "84%", "52%", "70%"];
const HORIZONTAL_BAR_WIDTHS = ["78%", "62%", "88%", "54%", "72%", "66%"];
const SKELETON_DIMENSIONS = {
  /**
   * Chart skeleton heights mirror the CHART_HEIGHT tiers (sm/md/lg).
   * Pakai sebagai `style={{ height: SKELETON_DIMENSIONS.chartHeight.* }}`
   * agar tinggi tetap konsisten dengan chart sungguhan.
   */
  chartHeight: {
    compact: CHART_HEIGHT.sm,
    bento: CHART_HEIGHT.lg,
    default: CHART_HEIGHT.md,
  },
} as const;

/**
 * StatsSkeleton - Placeholder for summary dashboard cards.
 * - variant="icon" (default): InventarisPage style (icon left + label + value + desc)
 * - variant="kpi": LaporanPage style (no icon, label top + value row + change badge)
 */
export function StatsSkeleton({
  variant = "icon",
  className,
}: {
  variant?: "icon" | "kpi";
  className?: string;
}) {
  if (variant === "kpi") {
    return (
      <div className={cn("grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3", className)}>
        {[...Array(4)].map((_, i) => (
          <div key={i} className="bg-bg-panel p-4 rounded-xl border border-border-panel shadow-sm">
            <Skeleton className="h-2 w-16 rounded-full opacity-50 mb-2" />
            <div className="flex items-end justify-between">
               <Skeleton className="h-5 w-20 rounded" />
               <Skeleton className="h-4 w-12 rounded opacity-40" />
            </div>
          </div>
        ))}
      </div>
    );
  }
  return (
    <div className={cn("grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3", className)}>
      {[...Array(4)].map((_, i) => (
        <div key={i} className="bg-bg-panel px-3 py-2 rounded-lg border border-border-panel shadow-sm flex items-center gap-2.5">
          <Skeleton className="w-7 h-7 rounded-lg shrink-0 opacity-60" />
          <Skeleton className="h-2 w-20 rounded-full opacity-50 flex-1" />
          <div className="flex items-baseline gap-1 shrink-0">
             <Skeleton className="h-3 w-6 rounded" />
             <Skeleton className="h-2 w-10 rounded-full opacity-30" />
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * ChartSkeleton - Compact card placeholder for analytics charts.
 * Matches LaporanPage chart cards: bg-bg-panel rounded-xl p-5 border shadow-sm.
 * - type='bar' (default): vertical bars with header
 * - type='pie': donut + legend grid (used for Category Impact)
 * - type='bar-horizontal': horizontal bars (Top SKU style)
 * - minimal: compact version with smaller header (same card though)
 */
export function ChartSkeleton({
  className,
  minimal,
  bento,
  type = 'bar',
}: {
  className?: string;
  minimal?: boolean;
  bento?: boolean;
  type?: 'bar' | 'pie' | 'bar-horizontal';
}) {
  const chartHeight = minimal
    ? SKELETON_DIMENSIONS.chartHeight.compact
    : bento
      ? SKELETON_DIMENSIONS.chartHeight.bento
      : SKELETON_DIMENSIONS.chartHeight.default;
  const wrapperClass = bento
    ? cn(R.xl, "bg-bg-panel p-8 border border-border-divider shadow-sm flex flex-col space-y-6 h-full")
    : "bg-bg-panel rounded-xl p-5 border border-border-panel shadow-sm flex flex-col space-y-5 h-full";

  return (
    <div className={cn(wrapperClass, className)}>
      {/* Header */}
      <div className="flex items-center justify-between">
         <div className="space-y-1.5">
            <Skeleton className="h-2.5 w-36 rounded-full" />
            {!minimal && <Skeleton className="h-2 w-48 rounded-full opacity-40" />}
         </div>
         {!minimal && <Skeleton className="h-6 w-24 rounded-lg opacity-50" />}
      </div>

      {/* Chart body */}
      {type === 'bar' ? (
        <div className="flex items-end gap-2 w-full pt-2" style={{ height: chartHeight }}>
          {[...Array(8)].map((_, i) => (
            <Skeleton
              key={i}
              className="flex-1 rounded-t-md opacity-60"
              style={{ height: BAR_HEIGHTS[i % BAR_HEIGHTS.length] }}
            />
          ))}
        </div>
      ) : type === 'bar-horizontal' ? (
        <div className="flex flex-col gap-3 w-full">
          {[...Array(6)].map((_, i) => (
            <div key={i} className="flex flex-col gap-1.5 w-full">
               <Skeleton className="h-2 w-24 rounded-full opacity-50" />
               <Skeleton
                 className="h-2 rounded-full opacity-60"
                 style={{ width: HORIZONTAL_BAR_WIDTHS[i % HORIZONTAL_BAR_WIDTHS.length] }}
               />
            </div>
          ))}
        </div>
      ) : (
        /* pie */
        <div className="flex flex-col items-center justify-center gap-4 flex-1">
          <Skeleton className="w-32 h-32 rounded-full border-[16px] border-border-divider opacity-60" />
          <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 w-full">
            {[...Array(4)].map((_, i) => (
              <div key={i} className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <Skeleton className="w-1.5 h-1.5 rounded-full" />
                  <Skeleton className="h-2 w-12 rounded-full opacity-50" />
                </div>
                <Skeleton className="h-2 w-6 rounded-full opacity-40" />
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * SettingsShellSkeleton - Placeholder for a PengaturanPage tab, inside its card.
 * Matches the panels: icon tile with two text lines, then four fields.
 */
export function SettingsShellSkeleton() {
  return (
    <div className="flex flex-col gap-4 p-6 md:p-8">
      <div className="flex items-start gap-3">
        <Skeleton className="size-10 shrink-0 rounded-xl" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-4 w-full max-w-72" />
        </div>
      </div>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {[...Array(4)].map((_, i) => (
          <Skeleton key={i} className="h-11 w-full rounded-xl" />
        ))}
      </div>
    </div>
  );
}
