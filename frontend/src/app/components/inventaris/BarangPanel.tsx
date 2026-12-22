"use client";

import { useId } from "react";
import { Dialog } from "radix-ui";
import { MODAL } from "@/app/lib/containers";
import { Z } from "@/app/lib/elevation";
import type { ProductRow } from "@/app/lib/inventaris-view";
import { PENGGUNA } from "@/app/lib/pengguna-ui";
import { cn } from "@/app/lib/utils";
import { BarangForm, useBarangDraft, type BarangFormProps } from "./BarangForm";

interface BarangPanelProps extends BarangFormProps {
  open: boolean;
  /** The product as it was when Ubah barang was pressed; null for a new one. */
  row: ProductRow | null;
  /** From 1280 px the panel sits beside the table; below it is a sheet. */
  docked: boolean;
}

/**
 * "Barang baru" and "Ubah barang": right panel on desktop, a sheet below. What
 * is typed lives here, because turning a tablet swaps one for the other. The
 * page gives a new `key` for every opening, so each one starts fresh.
 */
export function BarangPanel({ open, docked, row, ...form }: BarangPanelProps) {
  const titleId = useId();
  const draft = useBarangDraft(row);

  if (docked) {
    if (!open) return null;
    return (
      <aside aria-labelledby={titleId} className={PENGGUNA.aside}>
        <div className={PENGGUNA.panelScroll}>
          <BarangForm {...form} draft={draft} inDialog={false} titleId={titleId} />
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
        <Dialog.Overlay className={cn(Z.overlay, PENGGUNA.overlay)} />
        <Dialog.Content aria-describedby={undefined} className={cn(Z.modal, PENGGUNA.sheet, MODAL.maxHeight.md)}>
          <div className={PENGGUNA.panelScroll}>
            <BarangForm {...form} draft={draft} inDialog titleId={titleId} />
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
