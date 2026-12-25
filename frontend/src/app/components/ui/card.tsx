"use client";

import * as React from "react";

import { cn } from "@/app/lib/utils";
import { RevealCard, RevealFill, RevealItem } from "../motion/Reveal";

type CardProps = Omit<React.ComponentProps<typeof RevealCard>, "children"> & {
  children?: React.ReactNode;
  /** "lime" is the one main card of a screen: lime spreads over it as it opens. */
  tone?: "plain" | "lime";
};

/** White card with a thin line (SPEC 4.11: lines, not shadows). Inside a `RevealGroup` it rises, then its content appears. */
function Card({ tone = "plain", className, children, ...props }: CardProps) {
  return (
    <RevealCard
      data-slot="card"
      className={cn(
        "relative min-w-0 rounded-3xl border border-border-panel bg-bg-panel p-4 text-text-primary sm:p-5",
        tone === "lime" && "border-brand-lime text-on-lime",
        className,
      )}
      {...props}
    >
      {tone === "lime" && <RevealFill />}
      {children}
    </RevealCard>
  );
}

/** Card title, 18 px on every page, with the lime square marker (DESIGN 8). */
function CardTitle({ className, children, ...props }: React.ComponentProps<"h2">) {
  return (
    <h2
      data-slot="card-title"
      className={cn("m-0 flex items-center gap-2 text-title font-medium text-text-primary", className)}
      {...props}
    >
      <span aria-hidden="true" className="size-2.5 shrink-0 rounded-xs bg-brand-lime" />
      {children}
    </h2>
  );
}

function CardContent({ className, ...props }: React.ComponentProps<typeof RevealItem>) {
  return <RevealItem data-slot="card-content" className={cn("relative", className)} {...props} />;
}

export { Card, CardTitle, CardContent };
