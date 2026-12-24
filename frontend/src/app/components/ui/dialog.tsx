"use client";

import * as React from "react";
import { Dialog as DialogPrimitive } from "radix-ui";

import { Z } from "@/app/lib/elevation";
import { cn } from "@/app/lib/utils";

const Dialog = DialogPrimitive.Root;
const DialogTrigger = DialogPrimitive.Trigger;
const DialogTitle = DialogPrimitive.Title;
const DialogClose = DialogPrimitive.Close;

/** Centered window over a dimmed page. Focus stays inside, and Esc or a tap outside closes it. */
function DialogContent({ className, ...props }: React.ComponentProps<typeof DialogPrimitive.Content>) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay
        data-slot="dialog-overlay"
        className={cn(Z.overlay, "dimmed fixed inset-0 bg-on-lime/40")}
      />
      <DialogPrimitive.Content
        data-slot="dialog-content"
        className={cn(
          Z.modal,
          "floating fixed top-1/2 left-1/2 flex max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg -translate-1/2 flex-col",
          "overflow-hidden rounded-3xl border border-border-panel bg-bg-panel text-text-primary shadow-e3 outline-none dark:bg-bg-nested",
          className,
        )}
        {...props}
      />
    </DialogPrimitive.Portal>
  );
}

export { Dialog, DialogTrigger, DialogContent, DialogTitle, DialogClose };
