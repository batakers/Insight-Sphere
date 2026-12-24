import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/app/lib/utils";

const badgeVariants = cva(
  "inline-flex w-fit shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-caption whitespace-nowrap tabular-nums",
  {
    variants: {
      variant: {
        /** Good or running: a lime fill behind dark text. */
        lime: "bg-brand-lime text-on-lime",
        muted: "bg-bg-muted text-text-strong",
        outline: "border border-border-divider text-text-secondary",
        danger: "bg-danger-bg font-medium text-danger-text",
        warning: "bg-warning-bg text-warning-text",
        /** On a lime card, where lime and grey would not read. */
        onLime: "bg-on-lime text-brand-lime",
        onLimeQuiet: "bg-on-lime/10 text-on-lime",
      },
    },
    defaultVariants: { variant: "muted" },
  },
);

function Badge({ className, variant, ...props }: React.ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return <span data-slot="badge" className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { Badge };
