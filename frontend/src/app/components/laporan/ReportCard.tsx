"use client";

import type { ReactNode } from "react";
import { cn } from "@/app/lib/utils";
import { T } from "@/app/lib/typography";

/** Lime square marker before a card title (SPEC 4.11). */
export function CardTitle({ children, id }: { children: ReactNode; id?: string }) {
  return (
    <h2 id={id} className={cn(T.bodyEmphasis, "m-0 flex items-center gap-2 text-text-primary")}>
      <span aria-hidden="true" className="size-2.5 shrink-0 rounded-xs bg-brand-lime" />
      {children}
    </h2>
  );
}

/** White card with a thin line (SPEC 4.11: lines, not shadows). */
export function ReportCard({
  children,
  className,
  labelledBy,
  label,
}: {
  children: ReactNode;
  className?: string;
  labelledBy?: string;
  label?: string;
}) {
  return (
    <section
      aria-labelledby={labelledBy}
      aria-label={label}
      className={cn("min-w-0 rounded-3xl border border-border-panel bg-bg-panel p-4 sm:p-5", className)}
    >
      {children}
    </section>
  );
}
