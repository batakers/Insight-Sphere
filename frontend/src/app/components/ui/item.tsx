import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";

import { cn } from "@/app/lib/utils";

const itemVariants = cva("flex w-full gap-3 border-b border-border-divider px-2 py-3 text-left", {
  variants: {
    variant: {
      /** The row is a button; the one that is open in the panel is colored. */
      button: [
        "pressable min-h-14 items-center hover:bg-bg-readonly",
        "outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring",
        "aria-pressed:bg-bg-muted aria-pressed:hover:bg-bg-muted aria-[current=true]:bg-bg-muted aria-[current=true]:hover:bg-bg-muted",
      ],
      /** The row is the list item itself and only shows something. */
      static: "items-start last:border-b-0",
    },
  },
  defaultVariants: { variant: "button" },
});

/**
 * One row of a list. With `asChild` the row is a button or a list item; the
 * parts are spans, because that is all a button may hold.
 */
function Item({
  className,
  variant,
  asChild = false,
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof itemVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : "div";
  return <Comp data-slot="item" className={cn(itemVariants({ variant }), className)} {...props} />;
}

function ItemContent({ className, ...props }: React.ComponentProps<"span">) {
  return <span data-slot="item-content" className={cn("block min-w-0 flex-1", className)} {...props} />;
}

function ItemTitle({ className, ...props }: React.ComponentProps<"span">) {
  return <span data-slot="item-title" className={cn("block", className)} {...props} />;
}

function ItemDescription({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="item-description"
      className={cn("mt-0.5 block text-caption break-words text-text-secondary", className)}
      {...props}
    />
  );
}

/** What the row ends with: an amount, a status. */
function ItemActions({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="item-actions"
      className={cn("flex shrink-0 flex-col items-end gap-0.5 text-right text-body tabular-nums", className)}
      {...props}
    />
  );
}

export { Item, ItemContent, ItemTitle, ItemDescription, ItemActions };
