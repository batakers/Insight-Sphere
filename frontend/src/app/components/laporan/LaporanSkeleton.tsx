"use client";

import { cn } from "@/app/lib/utils";
import { CHART_HEIGHT } from "@/app/lib/charts";

const block = "block animate-pulse rounded-xl bg-bg-muted";
const card = "rounded-3xl border border-border-panel bg-bg-panel p-4 sm:p-5";

/**
 * Keadaan "Memuat" (SPEC 7, Keadaan layar): grey blocks the size of the final
 * cards, without zeros and without a large spinner.
 */
export function LaporanSkeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-label={label} className="appear-late flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        {[0, 1, 2].map((index) => (
          <div key={index} className={cn(card, "flex flex-col gap-3", index === 0 && "col-span-2 md:col-span-1")}>
            <span className={cn(block, "h-3.5 w-20")} />
            <span className={cn(block, "h-7 w-32")} />
            <span className={cn(block, "h-5 w-24 rounded-full")} />
          </div>
        ))}
      </div>
      <div className={card}>
        <span className={cn(block, "h-4 w-36")} />
        <span className={cn(block, "mt-2 h-3.5 w-56 max-w-full")} />
        <div className="mt-4 flex items-end gap-1.5" style={{ height: CHART_HEIGHT.sm }}>
          {[62, 70, 58, 74, 81, 49, 66, 72, 69, 75, 84, 55, 68, 40].map((height, index) => (
            <span key={index} className={cn(block, "flex-1 rounded-t-sm rounded-b-xs")} style={{ height: `${height}%` }} />
          ))}
        </div>
      </div>
      <div className={card}>
        <span className={cn(block, "h-4 w-28")} />
        {[0, 1, 2, 3].map((index) => (
          <span key={index} className={cn(block, "mt-3 h-9 w-full")} />
        ))}
      </div>
    </div>
  );
}
