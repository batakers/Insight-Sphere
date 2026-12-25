import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { Loader2 } from "lucide-react";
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
        /** Underlined words with a 44 px target. */
        link: "text-text-primary underline underline-offset-4 not-disabled:hover:text-text-strong",
        /** The second click of something that takes away. */
        danger: "bg-danger-bg text-danger-text ring-1 ring-danger-text ring-inset not-disabled:hover:opacity-90",
      },
      size: {
        default: "min-h-11 px-4 text-small",
        lg: "min-h-11.5 px-4.5 text-body",
        /** The last step at the till: pay, print, save the count. */
        xl: "min-h-13 px-5 text-body-lg",
        icon: "size-11",
      },
    },
    compoundVariants: [{ variant: "link", className: "px-0 text-body font-normal" }],
    defaultVariants: { variant: "default", size: "default" },
  },
);

type ButtonProps = React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
    /** The server is working on it: a spinner takes the place of the icon, and another press does nothing. */
    busy?: boolean;
    /** What the button says meanwhile: "Menyimpan…". */
    busyLabel?: React.ReactNode;
  };

/** shadcn/ui button in the Ritma style: pills of at least 44 px. */
function Button({
  className,
  variant,
  size,
  asChild = false,
  type = "button",
  busy = false,
  busyLabel,
  onClick,
  children,
  ...props
}: ButtonProps) {
  const classes = cn(buttonVariants({ variant, size }), className);
  if (asChild) {
    return (
      <Slot.Root data-slot="button" className={classes} onClick={onClick} {...props}>
        {children}
      </Slot.Root>
    );
  }
  return (
    <button
      data-slot="button"
      type={type}
      className={cn(classes, busy && "cursor-progress [&_svg:not([data-spinner])]:hidden")}
      // Not `disabled`: that would take the focus away while someone waits.
      aria-disabled={busy || undefined}
      aria-busy={busy || undefined}
      onClick={busy ? (event) => event.preventDefault() : onClick}
      {...props}
    >
      {busy ? <Loader2 data-spinner className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null}
      {busy && busyLabel ? busyLabel : children}
    </button>
  );
}

export { Button };
