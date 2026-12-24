"use client";

import * as React from "react";
import { ToggleGroup as ToggleGroupPrimitive } from "radix-ui";

import { cn } from "@/app/lib/utils";
import { ActivePill } from "../motion/ActivePill";

interface ToggleGroupProps<Value extends string>
  extends Omit<React.ComponentProps<"div">, "onChange" | "defaultValue" | "dir"> {
  value: Value;
  onValueChange: (value: Value) => void;
}

/** Segmented control for one choice (period, format, kind). Like radio buttons, an arrow key chooses the next option. */
function ToggleGroup<Value extends string>({ value, onValueChange, className, children, ...props }: ToggleGroupProps<Value>) {
  return (
    <ToggleGroupPrimitive.Root
      data-slot="toggle-group"
      type="single"
      value={value}
      // Radix reports "" when the chosen option is pressed again; one option always stays chosen.
      onValueChange={(next) => {
        if (next) onValueChange(next as Value);
      }}
      // Radix only moves the focus with the arrow keys.
      onFocus={(event) => {
        if (event.target.dataset.state === "off") event.target.click();
      }}
      className={cn("relative flex gap-1 rounded-full bg-bg-muted p-1", className)}
      {...props}
    >
      <ActivePill
        selector="[data-state=on]"
        activeKey={value}
        className="rounded-full bg-bg-panel ring-1 ring-border-control"
      />
      {children}
    </ToggleGroupPrimitive.Root>
  );
}

function ToggleGroupItem({ className, ...props }: React.ComponentProps<typeof ToggleGroupPrimitive.Item>) {
  return (
    <ToggleGroupPrimitive.Item
      data-slot="toggle-group-item"
      className={cn(
        "pressable relative flex min-h-11 min-w-0 flex-1 items-center justify-center rounded-full px-3.5 text-small whitespace-nowrap",
        "text-text-strong outline-none hover:text-text-primary data-[state=on]:font-medium data-[state=on]:text-text-primary",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring",
        className,
      )}
      {...props}
    />
  );
}

export { ToggleGroup, ToggleGroupItem };
