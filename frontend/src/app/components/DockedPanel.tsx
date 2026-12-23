"use client";

import { useId, type ReactNode } from "react";
import { Dialog } from "radix-ui";
import { MODAL } from "@/app/lib/containers";
import { Z } from "@/app/lib/elevation";
import { PENGGUNA } from "@/app/lib/pengguna-ui";
import { cn } from "@/app/lib/utils";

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
      <aside aria-labelledby={titleId} className={PENGGUNA.aside}>
        <div className={PENGGUNA.panelScroll}>{children({ inDialog: false, titleId })}</div>
      </aside>
    ) : null;
  }
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className={cn(Z.overlay, PENGGUNA.overlay)} />
        <Dialog.Content aria-describedby={undefined} className={cn(Z.modal, PENGGUNA.sheet, MODAL.maxHeight.md)}>
          <div className={PENGGUNA.panelScroll}>{children({ inDialog: true, titleId })}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
