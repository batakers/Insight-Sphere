import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";

import { cn } from "@/app/lib/utils";

const buttonVariants = cva(
  "pressable inline-flex shrink-0 items-center justify-center gap-2 rounded-full font-medium whitespace-nowrap outline-none " +
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring disabled:opacity-60 " +
    "[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        /** The one charcoal button of a screen or panel. */
        default: "bg-action-ink text-on-ink not-disabled:hover:opacity-90",
        /** The lime way to the cashier screen. */
        lime: "bg-brand-lime text-on-lime not-disabled:hover:brightness-95",
        outline: "border border-border-control bg-bg-panel text-text-primary not-disabled:hover:bg-bg-muted",
        secondary: "bg-bg-muted text-action-ink not-disabled:hover:bg-border-control",
        ghost: "text-text-secondary not-disabled:hover:text-text-primary",
      },
      size: {
        default: "min-h-11 px-4 text-small",
        lg: "min-h-11.5 px-4.5 text-body",
        /** The last step at the till: pay, print, save the count. */
        xl: "min-h-13 px-5 text-body-lg",
        icon: "size-11",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

type ButtonProps = React.ComponentProps<"button"> & VariantProps<typeof buttonVariants> & { asChild?: boolean };

/** shadcn/ui button in the Ritma style: pills of at least 44 px. */
function Button({ className, variant, size, asChild = false, type = "button", ...props }: ButtonProps) {
  const classes = cn(buttonVariants({ variant, size }), className);
  if (asChild) return <Slot.Root data-slot="button" className={classes} {...props} />;
  return <button data-slot="button" type={type} className={classes} {...props} />;
}

export { Button };
