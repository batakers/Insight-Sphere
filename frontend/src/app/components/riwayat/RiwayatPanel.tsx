"use client";

import { useId, useState } from "react";
import { Dialog } from "radix-ui";
import { useTranslation } from "@/app/i18n";
import { MODAL } from "@/app/lib/containers";
import { Z } from "@/app/lib/elevation";
import { RIWAYAT } from "@/app/lib/riwayat-ui";
import type { RiwayatRow } from "@/app/lib/riwayat-view";
import { cn } from "@/app/lib/utils";
import { RiwayatDetail } from "./RiwayatDetail";

interface RiwayatPanelProps {
  row: RiwayatRow | null;
  onClose: () => void;
  /** From 1280 px the panel sits beside the table; below it is a sheet. */
  docked: boolean;
}

/** Right panel on desktop, a sheet from the right on tablets and from the bottom on phones. */
export function RiwayatPanel({ row, onClose, docked }: RiwayatPanelProps) {
  const { t } = useTranslation();
  const titleId = useId();
  // Keep the last transaction while the sheet fades out, so it never flashes empty.
  const [lastRow, setLastRow] = useState(row);
  if (row && row !== lastRow) setLastRow(row);
  const shown = row ?? lastRow;

  if (docked) {
    if (!row) return null;
    return (
      <aside aria-labelledby={titleId} className={RIWAYAT.aside}>
        <div className={RIWAYAT.panelScroll}>
          <RiwayatDetail row={row} onClose={onClose} inDialog={false} titleId={titleId} />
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
        <Dialog.Overlay className={cn(Z.overlay, RIWAYAT.overlay)} />
        <Dialog.Content aria-describedby={undefined} className={cn(Z.modal, RIWAYAT.sheet, MODAL.maxHeight.md)}>
          {shown ? (
            <div className={RIWAYAT.panelScroll}>
              <RiwayatDetail row={shown} onClose={onClose} inDialog titleId={titleId} />
            </div>
          ) : (
            <Dialog.Title className="sr-only">{t("riwayat.panel.title")}</Dialog.Title>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
