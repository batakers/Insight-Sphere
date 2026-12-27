"use client";

import type { PendingInvite } from "@/app/lib/auth-client";
import type { PenggunaRow } from "@/app/lib/pengguna-view";
import { DockedPanel } from "../DockedPanel";
import { InviteDetail } from "./InviteDetail";
import { InviteForm } from "./InviteForm";
import { UserDetail, type UserDetailProps } from "./UserDetail";

/** What the panel shows: the invite form, or one account or invite. */
export type PanelView =
  | { kind: "form" }
  /** `created`: the form just made this invite; its answer holds the link. */
  | { kind: "row"; row: PenggunaRow; created: PendingInvite | null };

interface PenggunaPanelProps extends Omit<UserDetailProps, "row"> {
  view: PanelView | null;
  /** From 1280 px the panel sits beside the table; below it is a sheet. */
  docked: boolean;
  onInvited: (invite: PendingInvite) => void;
  onRevoked: (name: string) => void;
}

export function PenggunaPanel({ view, docked, onInvited, onRevoked, ...detail }: PenggunaPanelProps) {
  const { server, branches, selfTwoFactor, onClose } = detail;
  return (
    <DockedPanel open={view != null} docked={docked} onClose={onClose}>
      {(frame) => {
        if (!view) return null;
        if (view.kind === "form") return <InviteForm {...{ server, branches, selfTwoFactor, onClose, onInvited }} {...frame} />;
        const { row, created } = view;
        return row.kind === "invite" ? (
          <InviteDetail key={row.id} {...{ row, created, server, selfTwoFactor, onClose, onRevoked }} {...frame} />
        ) : (
          <UserDetail key={row.id} row={row} {...detail} {...frame} />
        );
      }}
    </DockedPanel>
  );
}
