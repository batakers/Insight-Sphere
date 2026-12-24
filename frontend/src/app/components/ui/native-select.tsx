import * as React from "react";
import { ChevronDown } from "lucide-react";

import { cn } from "@/app/lib/utils";

interface NativeSelectProps extends React.ComponentProps<"select"> {
  label: string;
  /** Only for the screen reader, where the name already stands beside the pill. */
  labelHidden?: boolean;
}

/**
 * Filter pill around the browser's own select, so a phone opens its own
 * picker. On phones two pills share a row when they fit; a long name is cut
 * off instead of widening the page.
 */
function NativeSelect({ label, labelHidden = false, className, ...props }: NativeSelectProps) {
  return (
    <label
      data-slot="native-select"
      className={cn(
        "relative flex min-h-11 max-w-full min-w-0 flex-[1_1_9.5rem] items-center gap-1 rounded-full border border-border-control bg-bg-field pr-8 pl-3 text-body md:gap-2 md:pr-9 md:pl-4",
        "hover:bg-bg-muted focus-within:outline-2 focus-within:outline-focus-ring md:flex-none",
        className,
      )}
    >
      <span className={labelHidden ? "sr-only" : "shrink-0 text-small text-text-secondary"}>{label}</span>
      <select
        // Reaches under the arrow, so a tap there opens the picker too.
        className="-mr-8 min-h-11 min-w-0 flex-1 appearance-none truncate border-0 bg-transparent pr-8 text-text-primary outline-none md:-mr-9 md:max-w-56 md:pr-9"
        {...props}
      />
      <ChevronDown aria-hidden="true" className="pointer-events-none absolute right-2.5 size-3.5 text-text-strong md:right-3.5" />
    </label>
  );
}

export { NativeSelect };
