import * as React from "react";

import { cn } from "@/app/lib/utils";

/** 44 px text field; 16 px text on touch screens comes from globals.css. */
function Input({ className, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      data-slot="input"
      className={cn(
        "block h-11 w-full min-w-0 rounded-xl border border-border-input bg-bg-field px-3.5 text-body text-text-primary outline-none",
        "placeholder:text-text-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring",
        "disabled:bg-bg-readonly disabled:text-text-strong aria-invalid:border-danger-text",
        className,
      )}
      {...props}
    />
  );
}

export { Input };
