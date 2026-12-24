"use client";

import * as React from "react";
import { Toggle as TogglePrimitive } from "radix-ui";

import { cn } from "@/app/lib/utils";

/** Pill for one quick choice (category, amount, percent): lime while it is the current one. */
function Toggle({ className, ...props }: React.ComponentProps<typeof TogglePrimitive.Root>) {
  return (
    <TogglePrimitive.Root
      data-slot="toggle"
      className={cn(
        "pressable flex min-h-11 shrink-0 items-center rounded-full bg-bg-muted px-4 text-small whitespace-nowrap text-text-strong tabular-nums outline-none",
        "hover:text-text-primary data-[state=on]:bg-brand-lime data-[state=on]:font-medium data-[state=on]:text-on-lime",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring disabled:opacity-60",
        className,
      )}
      {...props}
    />
  );
}

export { Toggle };
