"use client";

import { useId, type ReactNode } from "react";
import { Dialog } from "radix-ui";
import { MODAL } from "@/app/lib/containers";
import { Z } from "@/app/lib/elevation";
import { LAYANAN } from "@/app/lib/layanan-ui";
import { cn } from "@/app/lib/utils";

interface LayananPanelProps {
  open: boolean;
  /** From 1280 px the panel sits beside the list; below it is a sheet. */
  docked: boolean;
  onClose: () => void;
  children: (frame: { inDialog: boolean; titleId: string }) => ReactNode;
}

export function LayananPanel({ open, docked, onClose, children }: LayananPanelProps) {
  const titleId = useId();
  if (docked) {
    return open ? (
      <aside aria-labelledby={titleId} className={LAYANAN.aside}>
        <div className={LAYANAN.panelScroll}>{children({ inDialog: false, titleId })}</div>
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
        <Dialog.Overlay className={cn(Z.overlay, LAYANAN.overlay)} />
        <Dialog.Content aria-describedby={undefined} className={cn(Z.modal, LAYANAN.sheet, MODAL.maxHeight.md)}>
          <div className={LAYANAN.panelScroll}>{children({ inDialog: true, titleId })}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
