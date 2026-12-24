"use client";

import * as React from "react";
import { Dialog as DialogPrimitive } from "radix-ui";

import { Z } from "@/app/lib/elevation";
import { SAFE_AREA } from "@/app/lib/layout";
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

/**
 * Window for one task at the till (discount, shift, refund). Phones: the whole
 * screen, so the keyboard does not squeeze the PIN field. From 768 px: a card
 * of 480 px.
 */
function TaskDialogContent({ className, ...props }: React.ComponentProps<typeof DialogPrimitive.Content>) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay
        data-slot="dialog-overlay"
        className={cn(Z.overlay, "dimmed fixed inset-0 bg-bg-page md:bg-on-lime/50")}
      />
      <DialogPrimitive.Content
        data-slot="dialog-content"
        className={cn(
          Z.modal,
          SAFE_AREA.x,
          "fixed inset-0 flex flex-col bg-bg-panel text-text-primary outline-none",
          "pt-[env(safe-area-inset-top,0px)] pb-[env(safe-area-inset-bottom,0px)]",
          "md:m-auto md:h-fit md:max-h-[calc(100dvh-2rem)] md:w-120 md:rounded-4xl md:px-6 md:shadow-e3",
          "data-open:animate-in data-open:fade-in-0 data-open:duration-200 md:data-open:slide-in-from-bottom-4",
          "data-closed:animate-out data-closed:fade-out-0 data-closed:duration-120",
          className,
        )}
        {...props}
      />
    </DialogPrimitive.Portal>
  );
}

/** No frame of its own: the cards inside float over the dimmed page and scroll with it (payment done). */
function SceneDialogContent({ className, ...props }: React.ComponentProps<typeof DialogPrimitive.Content>) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay data-slot="dialog-overlay" className={cn(Z.overlay, "dimmed fixed inset-0 bg-on-lime/50")} />
      <DialogPrimitive.Content
        data-slot="dialog-content"
        className={cn(
          Z.modal,
          "fixed inset-0 flex items-start justify-center overflow-y-auto overscroll-contain px-4 outline-none",
          "pt-[max(1rem,env(safe-area-inset-top,0px))] pb-[max(1rem,env(safe-area-inset-bottom,0px))] md:items-center md:py-8",
          "data-open:animate-in data-open:fade-in-0 data-open:slide-in-from-bottom-4 data-open:duration-200 data-open:ease-out",
          className,
        )}
        {...props}
      />
    </DialogPrimitive.Portal>
  );
}

export { Dialog, DialogTrigger, DialogContent, TaskDialogContent, SceneDialogContent, DialogTitle, DialogClose };
