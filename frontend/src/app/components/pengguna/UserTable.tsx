"use client";

import { Badge } from "@/app/components/ui/badge";
import { DataTable, type DataColumn, type SortedHeader } from "@/app/components/ui/data-table";
import { useTranslation } from "@/app/i18n";
import { PENGGUNA } from "@/app/lib/pengguna-ui";
import type { BranchCell, PenggunaRow } from "@/app/lib/pengguna-view";
import { formatHistoryTime } from "@/app/lib/profil-view";

type Translate = ReturnType<typeof useTranslation>["t"];

/** "Kasir", "Manajer stok", … */
export function roleLabel(t: Translate, role: string): string {
  return t(`pengguna.role.${role}`);
}

/** "Semua cabang" for admin and owner, the branch name, or "Cabang 7" when the name is unknown. */
export function branchLabel(t: Translate, cell: BranchCell): string {
  if (cell.kind === "all") return t("pengguna.branch.all");
  if (cell.kind === "unset") return t("pengguna.branch.unset");
  return cell.name ?? t("pengguna.branch.number", { nbr: cell.storeNbr });
}

/** Which data the role reaches: every branch, one branch, or none yet. */
export function scopeLabel(t: Translate, cell: BranchCell): string {
  if (cell.kind === "all") return t("pengguna.panel.scope_all");
  if (cell.kind === "unset") return t("pengguna.panel.scope_unset");
  return t("pengguna.panel.scope_branch", { branch: branchLabel(t, cell) });
}

/** Status words and tag colour, shared by the table and the phone list. */
export function rowStatus(t: Translate, row: PenggunaRow): { label: string; tag: "muted" | "danger" | null } {
  if (row.kind === "invite") return { label: t("pengguna.status.waiting"), tag: "muted" };
  if (!row.active) return { label: t("pengguna.status.inactive"), tag: null };
  if (row.locked) return { label: t("pengguna.status.locked"), tag: "danger" };
  return { label: t("pengguna.status.active"), tag: null };
}

export const isInactive = (row: PenggunaRow) => row.kind === "user" && !row.active;

/** Letter avatar in an outlined circle (there is no photo in the list). */
export function UserAvatar({ initial, large = false }: { initial: string; large?: boolean }) {
  return (
    <span aria-hidden="true" className={large ? PENGGUNA.avatarLg : PENGGUNA.avatar}>
      {initial}
    </span>
  );
}

/** A dash that the screen reader hears as words. */
function NoValue({ label }: { label: string }) {
  return (
    <>
      <span aria-hidden="true" className={PENGGUNA.noValue}>
        —
      </span>
      <span className="sr-only">{label}</span>
    </>
  );
}

/** Nama, Peran, Cabang, 2FA, Terakhir masuk, Status. An invite has no 2FA and no sign-in yet. */
export function useUserColumns(): DataColumn<PenggunaRow>[] {
  const { t, lang } = useTranslation();
  return [
    {
      id: "name",
      title: t("pengguna.table.name"),
      sortBy: (row) => row.name,
      cell: (row) => (
        <>
          <UserAvatar initial={row.initial} />
          <span className="min-w-0">
            <span className={PENGGUNA.name}>{row.name}</span>
            {row.kind === "user" ? (
              <span className={PENGGUNA.username}>@{row.username}</span>
            ) : (
              <span className={PENGGUNA.inviteNote}>{t("pengguna.invite.no_account")}</span>
            )}
          </span>
        </>
      ),
    },
    {
      id: "role",
      title: t("pengguna.table.role"),
      sortBy: (row) => roleLabel(t, row.role),
      cell: (row) => roleLabel(t, row.role),
    },
    {
      id: "branch",
      title: t("pengguna.table.branch"),
      sortBy: (row) => branchLabel(t, row.branch),
      cell: (row) => branchLabel(t, row.branch),
    },
    {
      id: "two_factor",
      title: t("pengguna.table.two_factor"),
      sortBy: (row) => (row.kind === "user" && row.twoFactor ? 1 : undefined),
      cell: (row) =>
        row.kind === "user" && row.twoFactor ? (
          t("pengguna.two_factor.on")
        ) : (
          <NoValue label={t("pengguna.two_factor.off")} />
        ),
    },
    {
      id: "last_login",
      title: t("pengguna.table.last_login"),
      sortBy: (row) => (row.kind === "user" ? (row.lastLoginAt ?? undefined) : undefined),
      className: "tabular-nums",
      cell: (row) =>
        row.kind === "user" && row.lastLoginAt ? (
          formatHistoryTime(row.lastLoginAt, lang)
        ) : (
          <NoValue label={t("pengguna.last_login.never")} />
        ),
    },
    {
      id: "status",
      title: t("pengguna.table.status"),
      sortBy: (row) => rowStatus(t, row).label,
      cell: (row) => {
        const { label, tag } = rowStatus(t, row);
        return tag ? <Badge variant={tag}>{label}</Badge> : label;
      },
    },
  ];
}

interface UserTableProps {
  headers: SortedHeader<PenggunaRow>[];
  rows: PenggunaRow[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onSort: () => void;
}

/** Accounts and waiting invites (tablet and desktop). */
export function UserTable({ headers, rows, selectedId, onSelect, onSort }: UserTableProps) {
  const { t } = useTranslation();
  return (
    <DataTable
      tall
      label={t("pengguna.table.label")}
      headers={headers}
      rows={rows}
      rowKey={(row) => row.id}
      rowLabel={(row) => t("pengguna.row.open", { name: row.name })}
      quiet={isInactive}
      selectedKey={selectedId}
      onSelect={onSelect}
      onSort={onSort}
      className="min-w-150"
    />
  );
}
