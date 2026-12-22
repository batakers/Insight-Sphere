"use client";

import { useId, useState } from "react";
import { Dialog } from "radix-ui";
import { useTranslation } from "@/app/i18n";
import { MODAL } from "@/app/lib/containers";
import { Z } from "@/app/lib/elevation";
import { PENGGUNA } from "@/app/lib/pengguna-ui";
import type { PenggunaRow } from "@/app/lib/pengguna-view";
import { cn } from "@/app/lib/utils";
import { InviteDetail } from "./InviteDetail";
import { InviteForm } from "./InviteForm";
import { UserDetail, type UserDetailProps } from "./UserDetail";

/** What the panel shows: the invite form, or one account or invite. */
export type PanelView = { kind: "form" } | { kind: "row"; row: PenggunaRow; justCreated: boolean };

type PanelContentProps = Omit<UserDetailProps, "row"> & {
  view: PanelView;
  onInvited: (inviteId: string) => void;
  onRevoked: (name: string) => void;
};

function PanelContent({ view, onInvited, onRevoked, ...detail }: PanelContentProps) {
  const { server, branches, onClose, inDialog, titleId } = detail;
  if (view.kind === "form") {
    return <InviteForm {...{ server, branches, onClose, onInvited, inDialog, titleId }} />;
  }
  const { row, justCreated } = view;
  if (row.kind === "invite") {
    return <InviteDetail key={row.id} {...{ row, justCreated, server, onClose, onRevoked, inDialog, titleId }} />;
  }
  return <UserDetail key={row.id} row={row} {...detail} />;
}

type PanelProps = Omit<PanelContentProps, "view" | "inDialog" | "titleId"> & {
  view: PanelView | null;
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
export function PenggunaPanel({ view, docked, ...content }: PanelProps) {
  const { t } = useTranslation();
  const titleId = useId();
  // Keep the last content while the sheet fades out, so it never flashes empty.
  const [lastView, setLastView] = useState(view);
  if (view && view !== lastView) setLastView(view);
  const shown = view ?? lastView;

  if (docked) {
    if (!view) return null;
    return (
      <aside aria-labelledby={titleId} className={PENGGUNA.aside}>
        <div className={PENGGUNA.panelScroll}>
          <PanelContent view={view} inDialog={false} titleId={titleId} {...content} />
        </div>
      </aside>
    );
  }

  return (
    <Dialog.Root
      open={view != null}
      onOpenChange={(open) => {
        if (!open) content.onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className={cn(Z.overlay, PENGGUNA.overlay)} />
        <Dialog.Content aria-describedby={undefined} className={cn(Z.modal, PENGGUNA.sheet, MODAL.maxHeight.md)}>
          {shown ? (
            <div className={PENGGUNA.panelScroll}>
              <PanelContent view={shown} inDialog titleId={titleId} {...content} />
            </div>
          ) : (
            <Dialog.Title className="sr-only">{t("pengguna.panel.title")}</Dialog.Title>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
