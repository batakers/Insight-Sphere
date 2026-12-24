"use client";

import { DockedPanel } from "../DockedPanel";
import { ShiftDetail, type ShiftDetailData } from "./ShiftDetail";

interface ShiftPanelProps extends Omit<ShiftDetailData, "row"> {
  row: ShiftDetailData["row"] | null;
  /** From 1280 px the panel sits beside the table; below it is a sheet. */
  docked: boolean;
}

export function ShiftPanel({ row, docked, ...detail }: ShiftPanelProps) {
  return (
    <DockedPanel open={row != null} docked={docked} onClose={detail.onClose}>
      {(frame) => (row ? <ShiftDetail {...detail} {...frame} row={row} /> : null)}
    </DockedPanel>
  );
}
