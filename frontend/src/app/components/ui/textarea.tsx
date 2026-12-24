import * as React from "react";

import { cn } from "@/app/lib/utils";

/** Text over more than one line, in the look of `Input`. */
function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "block w-full min-w-0 resize-none rounded-xl border border-border-input bg-bg-field px-3.5 py-2.5 text-body text-text-primary outline-none",
        "placeholder:text-text-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring",
        "disabled:bg-bg-readonly disabled:text-text-strong aria-invalid:border-danger-text",
        className,
      )}
      {...props}
    />
  );
}

export { Textarea };
