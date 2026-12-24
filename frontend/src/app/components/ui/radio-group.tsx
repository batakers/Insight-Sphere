"use client";

import * as React from "react";
import { RadioGroup as RadioGroupPrimitive } from "radix-ui";

import { cn } from "@/app/lib/utils";
import { Label } from "./label";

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

interface RadioFieldProps extends React.ComponentProps<typeof RadioGroupPrimitive.Item> {
  label: React.ReactNode;
  help?: React.ReactNode;
}

/** One choice in its own frame, with a line that explains it. The whole frame can be pressed. */
function RadioField({ label, help, ...props }: RadioFieldProps) {
  return (
    <Label
      className={cn(
        "pressable mb-0 flex min-h-14 items-center gap-3 rounded-2xl border border-border-control bg-bg-panel px-3.5 py-2 text-body text-text-primary",
        "has-data-checked:border-action-ink has-data-checked:ring-1 has-data-checked:ring-action-ink",
      )}
    >
      <RadioGroupItem {...props} />
      <span className="min-w-0">
        {label}
        {help ? <span className="block text-caption text-text-secondary">{help}</span> : null}
      </span>
    </Label>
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

export { RadioGroup, RadioField, RadioCards, RadioCard };
