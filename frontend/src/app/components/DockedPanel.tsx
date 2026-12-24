"use client";

import { useId, useState, type ReactNode } from "react";
import { PENGGUNA } from "@/app/lib/pengguna-ui";
import { cn } from "@/app/lib/utils";
import type { PanelFrame } from "./PanelHead";
import { Sheet, SheetContent } from "./ui/sheet";

interface DockedPanelProps {
  open: boolean;
  /** From 1280 px the panel sits beside the list; below it is a sheet. */
  docked: boolean;
  onClose: () => void;
  children: (frame: PanelFrame) => ReactNode;
}

/** Detail or form beside a list. */
export function DockedPanel({ open, docked, onClose, children }: DockedPanelProps) {
  const titleId = useId();
  // The sheet keeps its last content while it slides away, or it would close empty.
  const [content, setContent] = useState(() => children);
  if (open && content !== children) setContent(() => children);

  if (docked) {
    return open ? (
      <aside aria-labelledby={titleId} className={cn(PENGGUNA.aside, "animate-in fade-in slide-in-from-right-6 duration-320 ease-out")}>
        <div className={PENGGUNA.panelScroll}>{children({ inDialog: false, titleId })}</div>
      </aside>
    ) : null;
  }
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <SheetContent aria-describedby={undefined}>
        <div className={PENGGUNA.panelScroll}>{content({ inDialog: true, titleId })}</div>
      </SheetContent>
    </Sheet>
  );
}
