"use client";

import { DockedPanel } from "../DockedPanel";
import { PettyForm, usePettyDraft, type PettyFormProps } from "./PettyForm";

interface PettyPanelProps extends PettyFormProps {
  /** Own open shift, or the only open one. */
  initialShift: string | null;
  /** From 1280 px the panel sits beside the table; below it is a sheet. */
  docked: boolean;
}

/** "Catat kas kecil". The page mounts it only while it is open. */
export function PettyPanel({ docked, initialShift, ...form }: PettyPanelProps) {
  const draft = usePettyDraft(initialShift);
  return (
    <DockedPanel open docked={docked} onClose={form.onClose}>
      {(frame) => <PettyForm {...form} {...frame} draft={draft} />}
    </DockedPanel>
  );
}
