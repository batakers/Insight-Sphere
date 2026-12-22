"use client";

import { useId } from "react";
import { Dialog } from "radix-ui";
import { MODAL } from "@/app/lib/containers";
import { Z } from "@/app/lib/elevation";
import { SHIFT_KAS } from "@/app/lib/shift-kas-ui";
import { cn } from "@/app/lib/utils";
import { PettyForm, usePettyDraft, type PettyFormProps } from "./PettyForm";

interface PettyPanelProps extends PettyFormProps {
  /** Own open shift, or the only open one. */
  initialShift: string | null;
  /** From 1280 px the panel sits beside the table; below it is a sheet. */
  docked: boolean;
}

/** Same frame as the shift detail: right panel on desktop, a sheet below 1280 px. */
export function PettyPanel({ docked, initialShift, ...form }: PettyPanelProps) {
  const titleId = useId();
  const draft = usePettyDraft(initialShift);

  if (docked) {
    return (
      <aside aria-labelledby={titleId} className={SHIFT_KAS.aside}>
        <div className={SHIFT_KAS.panelScroll}>
          <PettyForm {...form} draft={draft} inDialog={false} titleId={titleId} />
        </div>
      </aside>
    );
  }

  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) form.onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className={cn(Z.overlay, SHIFT_KAS.overlay)} />
        <Dialog.Content aria-describedby={undefined} className={cn(Z.modal, SHIFT_KAS.sheet, MODAL.maxHeight.md)}>
          <div className={SHIFT_KAS.panelScroll}>
            <PettyForm {...form} draft={draft} inDialog titleId={titleId} />
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
