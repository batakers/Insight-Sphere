import * as React from "react";
import { ChevronDown } from "lucide-react";

import { cn } from "@/app/lib/utils";

/** Filter pill around the browser's own select, so a phone opens its own picker. */
function NativeSelect({ label, className, ...props }: React.ComponentProps<"select"> & { label: string }) {
  return (
    <label
      data-slot="native-select"
      className={cn(
        "relative flex min-h-11 min-w-0 items-center gap-2 rounded-full border border-border-control bg-bg-field pr-9 pl-4 text-body",
        "hover:bg-bg-muted focus-within:outline-2 focus-within:outline-focus-ring",
        className,
      )}
    >
      <span className="shrink-0 text-small text-text-secondary">{label}</span>
      <select
        className="min-h-11 max-w-48 min-w-0 flex-1 appearance-none truncate border-0 bg-transparent text-text-primary outline-none"
        {...props}
      />
      <ChevronDown aria-hidden="true" className="pointer-events-none absolute right-3.5 size-3.5 text-text-strong" />
    </label>
  );
}

export { NativeSelect };
