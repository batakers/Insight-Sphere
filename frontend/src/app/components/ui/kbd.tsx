import * as React from "react";

import { cn } from "@/app/lib/utils";

/** A key cap: "Ctrl K", "Esc". */
function Kbd({ className, ...props }: React.ComponentProps<"kbd">) {
  return (
    <kbd
      data-slot="kbd"
      className={cn(
        "shrink-0 rounded-lg bg-bg-muted px-2 py-0.75 font-sans text-caption whitespace-nowrap text-text-strong",
        className,
      )}
      {...props}
    />
  );
}

export { Kbd };
