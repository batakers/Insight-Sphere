"use client";

import { useEffect } from "react";
import { barangFormChanged } from "@/app/lib/barang-view";
import type { ProductRow } from "@/app/lib/inventaris-view";
import { DockedPanel } from "../DockedPanel";
import { BarangForm, useBarangDraft, type BarangFormProps } from "./BarangForm";

interface BarangPanelProps extends BarangFormProps {
  open: boolean;
  /** The product as it was when Ubah barang was pressed; null for a new one. */
  row: ProductRow | null;
  /** From 1280 px the panel sits beside the table; below it is a sheet. */
  docked: boolean;
  /** Whether closing now would lose something that was typed. */
  onChanged: (changed: boolean) => void;
}

/**
 * "Barang baru" and "Ubah barang": right panel on desktop, a sheet below. What
 * is typed lives here, because turning a tablet swaps one for the other. The
 * page gives a new `key` for every opening, so each one starts fresh.
 */
export function BarangPanel({ open, docked, row, onChanged, ...form }: BarangPanelProps) {
  const draft = useBarangDraft(row);
  const changed = barangFormChanged(draft.start, draft.form);
  useEffect(() => onChanged(changed), [changed, onChanged]);
  return (
    <DockedPanel open={open} docked={docked} onClose={form.onClose}>
      {(frame) => <BarangForm {...form} {...frame} draft={draft} />}
    </DockedPanel>
  );
}
