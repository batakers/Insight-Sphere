"use client";

import * as React from "react";
import { Tooltip as TooltipPrimitive } from "radix-ui";

import { Z } from "@/app/lib/elevation";
import { cn } from "@/app/lib/utils";

interface TipProps extends Omit<React.ComponentProps<typeof TooltipPrimitive.Trigger>, "asChild"> {
  /** Nothing opens while there is no text. */
  text: React.ReactNode;
  side?: "top" | "right" | "bottom" | "left";
}

/**
 * A short explanation of the element inside, on hover and on keyboard focus.
 * Extra: a phone never shows it, so nothing may be said only here. The provider
 * is here and not around the app, so that pages without a tooltip do not load it.
 */
function Tip({ text, side, children, ...props }: TipProps) {
  return (
    <TooltipPrimitive.Provider delayDuration={300} disableHoverableContent>
      <TooltipPrimitive.Root open={text ? undefined : false}>
        <TooltipPrimitive.Trigger
          asChild
          {...props}
          onFocus={(event) => {
            // A closed menu gives the focus back to its button; that is not a question.
            if (!event.currentTarget.matches(":focus-visible")) event.preventDefault();
          }}
        >
          {children}
        </TooltipPrimitive.Trigger>
        <TooltipPrimitive.Portal>
          <TooltipPrimitive.Content
            data-slot="tooltip-content"
            side={side}
            sideOffset={6}
            collisionPadding={8}
            className={cn(
              Z.popover,
              "max-w-64 rounded-xl bg-action-ink px-3 py-2 text-caption break-words text-on-ink shadow-e2",
              "animate-in fade-in-0 duration-120",
            )}
          >
            {text}
          </TooltipPrimitive.Content>
        </TooltipPrimitive.Portal>
      </TooltipPrimitive.Root>
    </TooltipPrimitive.Provider>
  );
}

export { Tip };
