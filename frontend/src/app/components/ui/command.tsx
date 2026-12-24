"use client";

import * as React from "react";
import { Command as CommandPrimitive, useCommandState } from "cmdk";

import { cn } from "@/app/lib/utils";

/**
 * A search field with a list under it. The keyboard stays in the field: the
 * arrows choose, Enter picks, and Enter never sends the form around it.
 * `label` names the field for a screen reader.
 */
function Command({ className, ...props }: React.ComponentProps<typeof CommandPrimitive>) {
  return <CommandPrimitive data-slot="command" className={cn("flex min-w-0 flex-col", className)} {...props} />;
}

/**
 * The behavior only: put the field itself inside, as the child. The child gets
 * its id from cmdk; with another id, cmdk moves the focus out of the field.
 */
function CommandInput(props: Omit<React.ComponentProps<typeof CommandPrimitive.Input>, "asChild">) {
  return <CommandPrimitive.Input data-slot="command-input" asChild {...props} />;
}

function CommandList({ className, ...props }: React.ComponentProps<typeof CommandPrimitive.List>) {
  return (
    <CommandPrimitive.List
      data-slot="command-list"
      className={cn("overflow-y-auto overscroll-contain outline-none", className)}
      {...props}
    />
  );
}

const CommandEmpty = CommandPrimitive.Empty;

function CommandGroup({ className, ...props }: React.ComponentProps<typeof CommandPrimitive.Group>) {
  return (
    <CommandPrimitive.Group
      data-slot="command-group"
      className={cn(
        "**:[[cmdk-group-heading]]:px-4 **:[[cmdk-group-heading]]:py-1.5 **:[[cmdk-group-heading]]:text-caption **:[[cmdk-group-heading]]:text-text-secondary",
        className,
      )}
      {...props}
    />
  );
}

/** 44 px. The current one is grey; not on a phone, where nothing is current before a tap. */
function CommandItem({ className, ...props }: React.ComponentProps<typeof CommandPrimitive.Item>) {
  return (
    <CommandPrimitive.Item
      data-slot="command-item"
      className={cn(
        "group/item flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-xl px-2 py-2 text-left text-body outline-none select-none",
        "pointer-fine:data-[selected=true]:bg-bg-muted active:bg-bg-muted",
        className,
      )}
      {...props}
    />
  );
}

export { Command, CommandInput, CommandList, CommandEmpty, CommandGroup, CommandItem, useCommandState };
