"use client";

import { RevealRow } from "@/app/components/motion/Reveal";
import { Badge } from "@/app/components/ui/badge";
import { useTranslation } from "@/app/i18n";
import { PENGGUNA } from "@/app/lib/pengguna-ui";
import type { PenggunaRow } from "@/app/lib/pengguna-view";
import { cn } from "@/app/lib/utils";
import { branchLabel, isInactive, roleLabel, rowStatus, UserAvatar } from "./UserTable";

interface UserListProps {
  rows: PenggunaRow[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}

/**
 * Phone layout (< 768 px, board "Transaksi HP"): one row per account or
 * waiting invite with the avatar, name, `@username`, "Peran · Cabang", and a status tag. A row opens
 * the bottom sheet.
 */
export function UserList({ rows, selectedId, onSelect }: UserListProps) {
  const { t } = useTranslation();

  return (
    <ul aria-label={t("pengguna.list.label")} className={PENGGUNA.list}>
      {rows.map((row) => {
        const selected = row.id === selectedId;
        const inactive = isInactive(row);
        const status = rowStatus(t, row);
        return (
          <RevealRow key={row.id} className="last:[&>button]:border-b-0">
            <button
              type="button"
              onClick={() => onSelect(row.id)}
              aria-current={selected ? "true" : undefined}
              className={cn(PENGGUNA.listItem, selected && PENGGUNA.listItemSelected)}
            >
              <UserAvatar initial={row.initial} />
              <span className={cn(PENGGUNA.listText, inactive && PENGGUNA.muted)}>
                <span className={PENGGUNA.name}>{row.name}</span>
                {row.kind === "user" ? (
                  <span className={PENGGUNA.username}>@{row.username}</span>
                ) : (
                  <span className={PENGGUNA.inviteNote}>{t("pengguna.invite.no_account")}</span>
                )}
                <span className={PENGGUNA.listMeta}>
                  {roleLabel(t, row.role)} · {branchLabel(t, row.branch)}
                </span>
              </span>
              <Badge variant={status.tag ?? (inactive ? "outline" : "muted")}>{status.label}</Badge>
            </button>
          </RevealRow>
        );
      })}
    </ul>
  );
}
