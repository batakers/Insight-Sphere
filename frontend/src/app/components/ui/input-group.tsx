import * as React from "react";

import { cn } from "@/app/lib/utils";

/** Frame around a field with something in front or behind it: "Rp", "%". */
function InputGroup({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="input-group"
      className={cn(
        "flex h-12 min-w-0 items-center gap-2 rounded-xl border border-border-input bg-bg-field px-3 text-text-secondary",
        "focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-focus-ring has-[[aria-invalid=true]]:border-danger-text",
        className,
      )}
      {...props}
    />
  );
}

function InputGroupInput({ className, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      data-slot="input-group-input"
      type="text"
      autoComplete="off"
      className={cn(
        "w-full min-w-0 flex-1 border-0 bg-transparent p-0 text-body font-medium text-text-primary tabular-nums outline-none placeholder:text-text-secondary",
        className,
      )}
      {...props}
    />
  );
}

export { InputGroup, InputGroupInput };
