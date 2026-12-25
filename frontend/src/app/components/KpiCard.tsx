"use client";

import { useId, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { Card, CardContent } from "@/app/components/ui/card";
import { Tip } from "@/app/components/ui/tooltip";
import { T } from "@/app/lib/typography";
import { cn } from "@/app/lib/utils";

interface KpiCardProps {
  title: string;
  icon: LucideIcon;
  /** The one number the page is opened for: a lime card (DESIGN 8). */
  main?: boolean;
  /** Fill and color of the icon tile, when the number reports a problem. */
  iconClassName?: string;
  value: ReactNode;
  valueClassName?: string;
  /** Tooltip on the number: the exact amount, or how it is made up. */
  valueTitle?: string;
  /** Comparison or explanation under the number. */
  sub?: ReactNode;
  className?: string;
}

/** One number of a page: name and icon, the number, and what it is compared with. */
export function KpiCard({
  title,
  icon: Icon,
  main = false,
  iconClassName = "bg-bg-muted text-action-ink",
  value,
  valueClassName,
  valueTitle,
  sub,
  className,
}: KpiCardProps) {
  const titleId = useId();
  return (
    <Card
      aria-labelledby={titleId}
      tone={main ? "lime" : "plain"}
      className={cn("flex flex-col gap-2.5", className)}
    >
      <CardContent className="flex items-center justify-between gap-2">
        <h2 id={titleId} className={cn(T.small, "m-0 font-medium", !main && "text-text-strong")}>
          {title}
        </h2>
        <span
          aria-hidden="true"
          className={cn(
            "flex size-8 shrink-0 items-center justify-center rounded-xl",
            main ? "bg-on-lime text-brand-lime" : iconClassName,
          )}
        >
          <Icon className="size-4" strokeWidth={1.7} />
        </span>
      </CardContent>
      <Tip text={valueTitle}>
        {/* Money is never cut off: a long amount wraps at the space ("Rp" / "146.700"), never "…". */}
        <CardContent className={cn(T.numberKpi, "break-words", valueClassName)}>{value}</CardContent>
      </Tip>
      {sub ? (
        <CardContent
          className={cn(
            "flex flex-wrap items-center gap-1.5 text-caption md:gap-2 md:text-small",
            !main && "text-text-secondary",
          )}
        >
          {sub}
        </CardContent>
      ) : null}
    </Card>
  );
}
