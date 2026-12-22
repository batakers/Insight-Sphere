"use client";

import { useId, useState } from "react";
import { Dialog } from "radix-ui";
import { useTranslation } from "@/app/i18n";
import { MODAL } from "@/app/lib/containers";
import { Z } from "@/app/lib/elevation";
import { SHIFT_KAS } from "@/app/lib/shift-kas-ui";
import type { ShiftRow } from "@/app/lib/shift-kas-view";
import { cn } from "@/app/lib/utils";
import { ShiftDetail } from "./ShiftDetail";

interface ShiftPanelProps {
  row: ShiftRow | null;
  day: string;
  onClose: () => void;
  /** From 1280 px the panel sits beside the table; below it is a sheet. */
  docked: boolean;
}

/** Right panel on desktop, a sheet from the right on tablets and from the bottom on phones. */
export function ShiftPanel({ row, day, onClose, docked }: ShiftPanelProps) {
  const { t } = useTranslation();
  const titleId = useId();
  // Keep the last shift while the sheet fades out, so it never flashes empty.
  const [lastRow, setLastRow] = useState(row);
  if (row && row !== lastRow) setLastRow(row);
  const shown = row ?? lastRow;

  if (docked) {
    if (!row) return null;
    return (
      <aside aria-labelledby={titleId} className={SHIFT_KAS.aside}>
        <div className={SHIFT_KAS.panelScroll}>
          <ShiftDetail row={row} day={day} onClose={onClose} inDialog={false} titleId={titleId} />
        </div>
      </aside>
    );
  }

  return (
    <Dialog.Root
      open={row != null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className={cn(Z.overlay, SHIFT_KAS.overlay)} />
        <Dialog.Content aria-describedby={undefined} className={cn(Z.modal, SHIFT_KAS.sheet, MODAL.maxHeight.md)}>
          {shown ? (
            <div className={SHIFT_KAS.panelScroll}>
              <ShiftDetail row={shown} day={day} onClose={onClose} inDialog titleId={titleId} />
            </div>
          ) : (
            <Dialog.Title className="sr-only">{t("shiftkas.panel.title")}</Dialog.Title>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
