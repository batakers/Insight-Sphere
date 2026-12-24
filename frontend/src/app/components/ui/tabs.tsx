"use client";

import * as React from "react";
import { Tabs as TabsPrimitive } from "radix-ui";

import { cn } from "@/app/lib/utils";
import { ActivePill } from "../motion/ActivePill";

function Tabs(props: React.ComponentProps<typeof TabsPrimitive.Root>) {
  return <TabsPrimitive.Root data-slot="tabs" {...props} />;
}

/** Underlined tabs with counts; the line slides to the chosen tab. Scrolls sideways when they do not fit. */
function TabsList({
  value,
  after,
  className,
  children,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.List> & {
  value: string;
  /** A link to a related page, beside the tabs. */
  after?: React.ReactNode;
}) {
  return (
    <div className={cn("no-scrollbar flex gap-5.5 overflow-x-auto overflow-y-hidden shadow-[inset_0_-1px_0_var(--ritma-border-divider)]", className)}>
      <TabsPrimitive.List data-slot="tabs-list" className="relative flex shrink-0 gap-5.5" {...props}>
        <ActivePill selector="[data-state=active]" activeKey={value} className="border-b-2 border-action-ink" />
        {children}
      </TabsPrimitive.List>
      {after}
    </div>
  );
}

function TabsTrigger({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      data-slot="tabs-trigger"
      className={cn(
        "pressable relative flex min-h-11 shrink-0 items-center gap-1.5 px-0.5 text-body whitespace-nowrap text-text-strong outline-none",
        "hover:text-text-primary data-[state=active]:font-medium data-[state=active]:text-text-primary",
        "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus-ring",
        className,
      )}
      {...props}
    />
  );
}

function TabsContent({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Content>) {
  return (
    <TabsPrimitive.Content
      data-slot="tabs-content"
      className={cn(
        "outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring",
        className,
      )}
      {...props}
    />
  );
}

export { Tabs, TabsList, TabsTrigger, TabsContent };
