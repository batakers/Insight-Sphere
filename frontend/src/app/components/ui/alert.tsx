import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/app/lib/utils";

const alertVariants = cva(
  "flex items-center gap-3 rounded-2xl px-4 py-2.5 text-body text-text-primary outline-none",
  {
    variants: {
      variant: {
        /** Something to know first. */
        warning: "bg-warning-bg",
        /** It did not work. */
        danger: "bg-danger-bg",
        /** Nothing is wrong and nothing changed. */
        info: "bg-bg-readonly text-text-strong",
        /** News with an icon in front, on the sign-in screens. */
        outline: "items-start border border-border-panel bg-bg-panel py-3.5",
      },
    },
    defaultVariants: { variant: "warning" },
  },
);

/** One message in a colored box. */
function Alert({ className, variant, ...props }: React.ComponentProps<"div"> & VariantProps<typeof alertVariants>) {
  return <div data-slot="alert" role="alert" className={cn(alertVariants({ variant }), className)} {...props} />;
}

function AlertDescription({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="alert-description" className={cn("min-w-0 flex-1", className)} {...props} />;
}

/** Buttons at the end of the line. */
function AlertAction({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="alert-action" className={cn("flex shrink-0 items-center gap-3", className)} {...props} />;
}

export { Alert, AlertDescription, AlertAction };
