"use client";

import { useId, useState } from "react";
import { Dialog } from "radix-ui";
import { useTranslation } from "@/app/i18n";
import { MODAL } from "@/app/lib/containers";
import { Z } from "@/app/lib/elevation";
import { PENGGUNA } from "@/app/lib/pengguna-ui";
import type { UserRow } from "@/app/lib/pengguna-view";
import { cn } from "@/app/lib/utils";
import { UserDetail, type UserDetailProps } from "./UserDetail";

type PanelProps = Omit<UserDetailProps, "row" | "onClose" | "inDialog" | "titleId"> & {
  row: UserRow | null;
  onClose: () => void;
  /** From 1280 px the panel sits beside the table; below it is a sheet. */
  docked: boolean;
};

/**
 * Right panel (desktop, board Pengguna) or sheet: from the bottom on phones
 * (board "Transaksi HP"), from the right on tablets. The phone sheet takes
 * its maximum height from `MODAL.maxHeight.md` (85vh: the visible screen
 * even with the browser bar shown), with the home-indicator inset at the
 * bottom and its own scroll that does not move the page behind it.
 */
export function PenggunaPanel({ row, onClose, docked, ...detail }: PanelProps) {
  const { t } = useTranslation();
  const titleId = useId();
  // Keep the last account while the sheet fades out, so it never flashes empty.
  const [lastRow, setLastRow] = useState(row);
  if (row && row !== lastRow) setLastRow(row);
  const shown = row ?? lastRow;

  if (docked) {
    if (!row) return null;
    return (
      <aside aria-labelledby={titleId} className={PENGGUNA.aside}>
        <div className={PENGGUNA.panelScroll}>
          <UserDetail key={row.id} row={row} onClose={onClose} inDialog={false} titleId={titleId} {...detail} />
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
        <Dialog.Overlay className={cn(Z.overlay, PENGGUNA.overlay)} />
        <Dialog.Content aria-describedby={undefined} className={cn(Z.modal, PENGGUNA.sheet, MODAL.maxHeight.md)}>
          {shown ? (
            <div className={PENGGUNA.panelScroll}>
              <UserDetail key={shown.id} row={shown} onClose={onClose} inDialog titleId={titleId} {...detail} />
            </div>
          ) : (
            <Dialog.Title className="sr-only">{t("pengguna.panel.title")}</Dialog.Title>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
