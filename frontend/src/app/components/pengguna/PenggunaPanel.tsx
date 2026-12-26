"use client";

import type { PenggunaRow } from "@/app/lib/pengguna-view";
import { DockedPanel } from "../DockedPanel";
import { InviteDetail } from "./InviteDetail";
import { InviteForm } from "./InviteForm";
import { UserDetail, type UserDetailProps } from "./UserDetail";

/** What the panel shows: the invite form, or one account or invite. */
export type PanelView = { kind: "form" } | { kind: "row"; row: PenggunaRow; justCreated: boolean };

interface PenggunaPanelProps extends Omit<UserDetailProps, "row"> {
  view: PanelView | null;
  /** From 1280 px the panel sits beside the table; below it is a sheet. */
  docked: boolean;
  onInvited: (inviteId: string) => void;
  onRevoked: (name: string) => void;
}

export function PenggunaPanel({ view, docked, onInvited, onRevoked, ...detail }: PenggunaPanelProps) {
  const { server, branches, selfTwoFactor, onClose } = detail;
  return (
    <DockedPanel open={view != null} docked={docked} onClose={onClose}>
      {(frame) => {
        if (!view) return null;
        if (view.kind === "form") return <InviteForm {...{ server, branches, selfTwoFactor, onClose, onInvited }} {...frame} />;
        const { row, justCreated } = view;
        return row.kind === "invite" ? (
          <InviteDetail key={row.id} {...{ row, justCreated, server, onClose, onRevoked }} {...frame} />
        ) : (
          <UserDetail key={row.id} row={row} {...detail} {...frame} />
        );
      }}
    </DockedPanel>
  );
}
