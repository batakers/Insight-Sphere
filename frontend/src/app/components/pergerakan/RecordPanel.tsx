"use client";

import { useTransferDestinations } from "@/app/hooks/usePergerakanData";
import type { MovementForm } from "@/app/lib/pergerakan-view";
import { DockedPanel } from "../DockedPanel";
import { RecordForm, useRecordDraft, type RecordFormProps } from "./RecordForm";

interface RecordPanelProps extends Omit<RecordFormProps, "destinations"> {
  open: boolean;
  /** Own branch of a stock manager, or the branch chosen in the filter; an item when opened from Inventaris. */
  initialForm: MovementForm;
  /** From 1280 px the panel sits beside the table; below it is a sheet. */
  docked: boolean;
}

/** "Catat pergerakan". What is typed lives here, because turning a tablet swaps the sheet for the docked panel. */
export function RecordPanel({ open, docked, initialForm, ...props }: RecordPanelProps) {
  const draft = useRecordDraft(initialForm);
  const { kind, productId, storeNbr } = draft.form;
  const destinations = useTransferDestinations(productId, storeNbr, open && kind === "transfer");

  return (
    <DockedPanel open={open} docked={docked} onClose={props.onClose}>
      {(frame) => <RecordForm {...props} {...frame} destinations={destinations} draft={draft} />}
    </DockedPanel>
  );
}
