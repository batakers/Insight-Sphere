"use client";

import { isValidElement, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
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

/** Detail or form beside a list. Closing it returns the focus to the button that opened it. */
export function DockedPanel({ open, docked, onClose, children }: DockedPanelProps) {
  const titleId = useId();
  // The sheet keeps its last content while it slides away, or it would close empty.
  const [content, setContent] = useState(() => children);
  if (open && content !== children) setContent(() => children);

  const body = docked && open ? children({ inDialog: false, titleId }) : null;
  const subject = isValidElement(body) ? body.key : null;

  const opener = useRef<HTMLElement | null>(null);
  // A layout effect, so before the content takes the focus.
  useLayoutEffect(() => {
    const active = document.activeElement;
    if (open && active instanceof HTMLElement && active !== document.body) opener.current = active;
  }, [open, subject]);
  useEffect(() => {
    if (!open) return;
    return () => {
      // The sheet still holds the focus while it slides away, and returns it itself.
      if (document.activeElement === document.body) opener.current?.focus();
    };
  }, [open]);

  /** Something in the panel was pressed. */
  const acted = useRef(false);
  useEffect(() => {
    // The form became the detail (or the other way round), and the pressed button went with it.
    if (acted.current && document.activeElement === document.body) document.getElementById(titleId)?.focus();
    acted.current = false;
  }, [subject, titleId]);

  if (docked) {
    if (!open) return null;
    return (
      <aside
        aria-labelledby={titleId}
        onClickCapture={() => {
          acted.current = true;
        }}
        className={cn(PENGGUNA.aside, "animate-in fade-in slide-in-from-right-6 duration-320 ease-out")}
      >
        {/* The key of the content: another branch starts at the top, not where the last one was scrolled to. */}
        <div key={subject} className={PENGGUNA.panelScroll}>
          {body}
        </div>
      </aside>
    );
  }
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <SheetContent
        aria-describedby={undefined}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          if (opener.current?.isConnected) opener.current.focus();
        }}
      >
        <div className={PENGGUNA.panelScroll}>{content({ inDialog: true, titleId })}</div>
      </SheetContent>
    </Sheet>
  );
}
