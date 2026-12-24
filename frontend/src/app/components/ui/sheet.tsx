"use client";

import * as React from "react";
import { Dialog as SheetPrimitive } from "radix-ui";

import { Z } from "@/app/lib/elevation";
import { cn } from "@/app/lib/utils";

const Sheet = SheetPrimitive.Root;
const SheetTitle = SheetPrimitive.Title;

/** Phones: from the bottom with rounded corners. From 768 px: the full height, from the right. */
function SheetContent({ className, ...props }: React.ComponentProps<typeof SheetPrimitive.Content>) {
  return (
    <SheetPrimitive.Portal>
      <SheetPrimitive.Overlay
        data-slot="sheet-overlay"
        className={cn(
          Z.overlay,
          "fixed inset-0 bg-on-lime/40 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0",
        )}
      />
      <SheetPrimitive.Content
        data-slot="sheet-content"
        className={cn(
          Z.modal,
          "fixed inset-x-0 bottom-0 flex max-h-[92dvh] flex-col rounded-t-4xl bg-bg-panel text-text-primary shadow-e3 outline-none",
          "pr-[env(safe-area-inset-right,0px)] pb-[env(safe-area-inset-bottom,0px)] pl-[env(safe-area-inset-left,0px)]",
          "md:inset-y-0 md:right-0 md:left-auto md:max-h-none md:w-[min(26rem,100vw)] md:rounded-none md:border-l md:border-border-panel",
          "md:pt-[env(safe-area-inset-top,0px)] md:pl-0",
          "data-open:animate-in data-open:fade-in-0 data-open:slide-in-from-bottom-16 data-open:duration-320 data-open:ease-out",
          "md:data-open:slide-in-from-bottom-0 md:data-open:slide-in-from-right-16",
          "data-closed:animate-out data-closed:fade-out-0 data-closed:duration-120",
          className,
        )}
        {...props}
      />
    </SheetPrimitive.Portal>
  );
}

export { Sheet, SheetContent, SheetTitle };
