"use client";

import { RevealRow } from "@/app/components/motion/Reveal";
import { Badge } from "@/app/components/ui/badge";
import { Item, ItemContent, ItemDescription, ItemTitle } from "@/app/components/ui/item";
import { useTranslation } from "@/app/i18n";
import { PENGGUNA } from "@/app/lib/pengguna-ui";
import type { PenggunaRow } from "@/app/lib/pengguna-view";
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
            <Item asChild>
              <button type="button" onClick={() => onSelect(row.id)} aria-current={selected ? "true" : undefined}>
                <UserAvatar initial={row.initial} />
                <ItemContent className={inactive ? PENGGUNA.muted : undefined}>
                  <ItemTitle className="leading-tight">{row.name}</ItemTitle>
                  {row.kind === "user" ? (
                    <ItemDescription className="font-mono text-micro">@{row.username}</ItemDescription>
                  ) : (
                    <ItemDescription>{t("pengguna.invite.no_account")}</ItemDescription>
                  )}
                  <ItemDescription className="truncate">
                    {roleLabel(t, row.role)} · {branchLabel(t, row.branch)}
                  </ItemDescription>
                </ItemContent>
                <Badge variant={status.tag ?? (inactive ? "outline" : "muted")}>{status.label}</Badge>
              </button>
            </Item>
          </RevealRow>
        );
      })}
    </ul>
  );
}
