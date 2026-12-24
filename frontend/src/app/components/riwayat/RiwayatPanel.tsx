"use client";

import { DockedPanel } from "../DockedPanel";
import { RiwayatDetail, type RiwayatDetailData } from "./RiwayatDetail";

interface RiwayatPanelProps {
  /** null until a sale was opened. */
  sale: RiwayatDetailData | null;
  open: boolean;
  onClose: () => void;
  /** From 1280 px the panel sits beside the table; below it is a sheet. */
  docked: boolean;
}

export function RiwayatPanel({ sale, open, onClose, docked }: RiwayatPanelProps) {
  return (
    <DockedPanel open={open && sale != null} docked={docked} onClose={onClose}>
      {(frame) => (sale ? <RiwayatDetail key={sale.row.id} {...sale} {...frame} /> : null)}
    </DockedPanel>
  );
}
