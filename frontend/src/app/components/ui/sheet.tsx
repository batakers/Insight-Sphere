"use client";

import * as React from "react";
import { Dialog as SheetPrimitive } from "radix-ui";

import { Z } from "@/app/lib/elevation";
import { SAFE_AREA } from "@/app/lib/layout";
import { cn } from "@/app/lib/utils";

const Sheet = SheetPrimitive.Root;
const SheetTitle = SheetPrimitive.Title;
const SheetClose = SheetPrimitive.Close;

const SIDES = {
  /** Phones: from the bottom with rounded corners. From 768 px: the full height, from the right. */
  detail:
    "inset-x-0 bottom-0 max-h-[92dvh] rounded-t-4xl " +
    "pr-[env(safe-area-inset-right,0px)] pb-[env(safe-area-inset-bottom,0px)] pl-[env(safe-area-inset-left,0px)] " +
    "md:inset-y-0 md:right-0 md:left-auto md:max-h-none md:w-[min(26rem,100vw)] md:rounded-none md:border-l md:border-border-panel " +
    "md:pt-[env(safe-area-inset-top,0px)] md:pl-0 " +
    "data-open:fade-in-0 data-open:slide-in-from-bottom-16 data-open:duration-320 " +
    "md:data-open:slide-in-from-bottom-0 md:data-open:slide-in-from-right-16 data-closed:fade-out-0",
  /** The order at the till below 1024 px: from the bottom, as high as it needs. */
  order:
    "inset-x-0 bottom-0 max-h-[92dvh] rounded-t-4xl pb-[env(safe-area-inset-bottom,0px)] " +
    SAFE_AREA.x +
    " data-open:slide-in-from-bottom data-open:duration-200 data-closed:slide-out-to-bottom",
} as const;

function SheetContent({
  side = "detail",
  className,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Content> & { side?: keyof typeof SIDES }) {
  return (
    <SheetPrimitive.Portal>
      <SheetPrimitive.Overlay
        data-slot="sheet-overlay"
        className={cn(
          Z.overlay,
          "dimmed fixed inset-0 bg-on-lime/40",
        )}
      />
      <SheetPrimitive.Content
        data-slot="sheet-content"
        className={cn(
          Z.modal,
          "fixed flex flex-col bg-bg-panel text-text-primary shadow-e3 outline-none",
          "data-open:animate-in data-open:ease-out data-closed:animate-out data-closed:duration-120 data-closed:ease-in",
          SIDES[side],
          className,
        )}
        {...props}
      />
    </SheetPrimitive.Portal>
  );
}

export { Sheet, SheetContent, SheetTitle, SheetClose };
