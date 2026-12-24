"use client";

import * as React from "react";
import { RadioGroup as RadioGroupPrimitive } from "radix-ui";

import { cn } from "@/app/lib/utils";

function RadioGroup({ className, ...props }: React.ComponentProps<typeof RadioGroupPrimitive.Root>) {
  return <RadioGroupPrimitive.Root data-slot="radio-group" className={cn("grid w-full gap-2", className)} {...props} />;
}

/** 18 px dot; the row around it is the 44 px target. */
function RadioGroupItem({ className, ...props }: React.ComponentProps<typeof RadioGroupPrimitive.Item>) {
  return (
    <RadioGroupPrimitive.Item
      data-slot="radio-group-item"
      className={cn(
        "flex size-4.5 shrink-0 items-center justify-center rounded-full border border-border-input bg-bg-field transition-colors outline-none",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring disabled:opacity-60",
        "data-checked:border-action-ink data-checked:bg-action-ink",
        className,
      )}
      {...props}
    >
      <RadioGroupPrimitive.Indicator
        data-slot="radio-group-indicator"
        className="size-2 rounded-full bg-on-ink animate-in zoom-in-50 duration-120"
      />
    </RadioGroupPrimitive.Item>
  );
}

/** Two or three big choices beside each other; the current one is lime. */
function RadioCards({ className, ...props }: React.ComponentProps<typeof RadioGroupPrimitive.Root>) {
  return (
    <RadioGroupPrimitive.Root data-slot="radio-cards" className={cn("grid auto-cols-fr grid-flow-col gap-2", className)} {...props} />
  );
}

function RadioCard({ className, ...props }: React.ComponentProps<typeof RadioGroupPrimitive.Item>) {
  return (
    <RadioGroupPrimitive.Item
      data-slot="radio-card"
      className={cn(
        "pressable flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-bg-panel text-body text-text-primary ring-1 ring-border-control outline-none ring-inset",
        "hover:bg-bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring disabled:opacity-60",
        "data-checked:bg-brand-lime data-checked:font-medium data-checked:text-on-lime data-checked:ring-transparent",
        className,
      )}
      {...props}
    />
  );
}

export { RadioGroup, RadioGroupItem, RadioCards, RadioCard };
