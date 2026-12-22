"use client";

import { useTranslation } from "@/app/i18n";
import { PENGGUNA } from "@/app/lib/pengguna-ui";
import type { UserRow } from "@/app/lib/pengguna-view";
import { cn } from "@/app/lib/utils";
import { branchLabel, roleLabel, UserAvatar } from "./UserTable";

interface UserListProps {
  rows: UserRow[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}

/**
 * Phone layout (< 768 px, board "Transaksi HP"): one row per account with the
 * avatar, name, `@username`, "Peran · Cabang", and a status tag. A row opens
 * the bottom sheet.
 */
export function UserList({ rows, selectedId, onSelect }: UserListProps) {
  const { t } = useTranslation();

  return (
    <ul aria-label={t("pengguna.list.label")} className={PENGGUNA.list}>
      {rows.map((row) => {
        const selected = row.id === selectedId;
        return (
          <li key={row.id} className="last:[&>button]:border-b-0">
            <button
              type="button"
              onClick={() => onSelect(row.id)}
              aria-current={selected ? "true" : undefined}
              className={cn(PENGGUNA.listItem, selected && PENGGUNA.listItemSelected)}
            >
              <UserAvatar initial={row.initial} />
              <span className={cn(PENGGUNA.listText, !row.active && PENGGUNA.muted)}>
                <span className={PENGGUNA.name}>{row.name}</span>
                <span className={PENGGUNA.username}>@{row.username}</span>
                <span className={PENGGUNA.listMeta}>
                  {roleLabel(t, row.role)} · {branchLabel(t, row.branch)}
                </span>
              </span>
              <span className={cn(PENGGUNA.statusTag, row.active ? PENGGUNA.statusActive : PENGGUNA.statusInactive)}>
                {row.active ? t("pengguna.status.active") : t("pengguna.status.inactive")}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
