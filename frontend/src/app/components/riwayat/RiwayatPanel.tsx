"use client";

import { useId } from "react";
import { Dialog } from "radix-ui";
import { useTranslation } from "@/app/i18n";
import { MODAL } from "@/app/lib/containers";
import { Z } from "@/app/lib/elevation";
import { RIWAYAT } from "@/app/lib/riwayat-ui";
import { cn } from "@/app/lib/utils";
import { RiwayatDetail, type RiwayatDetailData } from "./RiwayatDetail";

interface RiwayatPanelProps {
  /** null until a sale was opened. Stays while the sheet fades out, so it never flashes empty. */
  sale: RiwayatDetailData | null;
  open: boolean;
  onClose: () => void;
  /** From 1280 px the panel sits beside the table; below it is a sheet. */
  docked: boolean;
}

/** Right panel on desktop, a sheet from the right on tablets and from the bottom on phones. */
export function RiwayatPanel({ sale, open, onClose, docked }: RiwayatPanelProps) {
  const { t } = useTranslation();
  const titleId = useId();

  if (docked) {
    if (!open || !sale) return null;
    return (
      <aside aria-labelledby={titleId} className={RIWAYAT.aside}>
        <div className={RIWAYAT.panelScroll}>
          <RiwayatDetail key={sale.row.id} {...sale} inDialog={false} titleId={titleId} />
        </div>
      </aside>
    );
  }

  return (
    <Dialog.Root
      open={open && sale != null}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className={cn(Z.overlay, RIWAYAT.overlay)} />
        <Dialog.Content aria-describedby={undefined} className={cn(Z.modal, RIWAYAT.sheet, MODAL.maxHeight.md)}>
          {sale ? (
            <div className={RIWAYAT.panelScroll}>
              <RiwayatDetail key={sale.row.id} {...sale} inDialog titleId={titleId} />
            </div>
          ) : (
            <Dialog.Title className="sr-only">{t("riwayat.panel.title")}</Dialog.Title>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
