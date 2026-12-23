"use client";

import { useId } from "react";
import { Dialog } from "radix-ui";
import { useTransferDestinations } from "@/app/hooks/usePergerakanData";
import { MODAL } from "@/app/lib/containers";
import { Z } from "@/app/lib/elevation";
import { GERAK } from "@/app/lib/pergerakan-ui";
import type { MovementForm } from "@/app/lib/pergerakan-view";
import { cn } from "@/app/lib/utils";
import { RecordForm, useRecordDraft, type RecordFormProps } from "./RecordForm";

interface RecordPanelProps extends Omit<RecordFormProps, "destinations"> {
  open: boolean;
  /** Own branch of a stock manager, or the branch chosen in the filter; an item when opened from Inventaris. */
  initialForm: MovementForm;
  /** From 1280 px the panel sits beside the table; below it is a sheet. */
  docked: boolean;
}

/** Right panel on desktop, a sheet from the right on tablets and from the bottom on phones. */
export function RecordPanel({ open, docked, initialForm, ...props }: RecordPanelProps) {
  const titleId = useId();
  const draft = useRecordDraft(initialForm);
  const { kind, productId, storeNbr } = draft.form;
  const destinations = useTransferDestinations(productId, storeNbr, open && kind === "transfer");
  const form = { ...props, destinations };

  if (docked) {
    if (!open) return null;
    return (
      <aside aria-labelledby={titleId} className={GERAK.aside}>
        <div className={GERAK.panelScroll}>
          <RecordForm {...form} draft={draft} inDialog={false} titleId={titleId} />
        </div>
      </aside>
    );
  }

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) form.onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className={cn(Z.overlay, GERAK.overlay)} />
        <Dialog.Content aria-describedby={undefined} className={cn(Z.modal, GERAK.sheet, MODAL.maxHeight.md)}>
          <div className={GERAK.panelScroll}>
            <RecordForm {...form} draft={draft} inDialog titleId={titleId} />
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
