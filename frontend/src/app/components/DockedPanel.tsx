"use client";

import { useId, type ReactNode } from "react";
import { PENGGUNA } from "@/app/lib/pengguna-ui";
import { cn } from "@/app/lib/utils";
import { Sheet, SheetContent } from "./ui/sheet";

interface DockedPanelProps {
  open: boolean;
  /** From 1280 px the panel sits beside the list; below it is a sheet. */
  docked: boolean;
  onClose: () => void;
  children: (frame: { inDialog: boolean; titleId: string }) => ReactNode;
}

/** Detail or form beside a list (Layanan, Promo). */
export function DockedPanel({ open, docked, onClose, children }: DockedPanelProps) {
  const titleId = useId();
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
        <div className={PENGGUNA.panelScroll}>{children({ inDialog: true, titleId })}</div>
      </SheetContent>
    </Sheet>
  );
}
