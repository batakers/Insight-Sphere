"use client";

import * as React from "react";
import { Popover as PopoverPrimitive } from "radix-ui";

import { Z } from "@/app/lib/elevation";
import { cn } from "@/app/lib/utils";

const Popover = PopoverPrimitive.Root;
const PopoverTrigger = PopoverPrimitive.Trigger;

function PopoverContent({
  className,
  align = "end",
  sideOffset = 8,
  collisionPadding = 12,
  ...props
}: React.ComponentProps<typeof PopoverPrimitive.Content>) {
  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Content
        data-slot="popover-content"
        align={align}
        sideOffset={sideOffset}
        collisionPadding={collisionPadding}
        className={cn(
          Z.popover,
          "floating max-h-(--radix-popover-content-available-height) max-w-(--radix-popover-content-available-width)",
          "origin-(--radix-popover-content-transform-origin) rounded-2xl border border-border-panel bg-bg-panel p-4 text-text-primary",
          "shadow-e2 outline-none dark:bg-bg-nested",
          className,
        )}
        {...props}
      />
    </PopoverPrimitive.Portal>
  );
}

export { Popover, PopoverTrigger, PopoverContent };
