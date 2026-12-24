"use client";

import type { ProductRow } from "@/app/lib/inventaris-view";
import { DockedPanel } from "../DockedPanel";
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
  const draft = useBarangDraft(row);
  return (
    <DockedPanel open={open} docked={docked} onClose={form.onClose}>
      {(frame) => <BarangForm {...form} {...frame} draft={draft} />}
    </DockedPanel>
  );
}
