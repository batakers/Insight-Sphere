"use client";

import { useTranslation } from "@/app/i18n";
import { PENGGUNA } from "@/app/lib/pengguna-ui";
import type { BranchCell, PenggunaRow } from "@/app/lib/pengguna-view";
import { formatHistoryTime } from "@/app/lib/profil-view";
import { cn } from "@/app/lib/utils";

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

/** Status words and chip colour, shared by the table and the phone list. */
export function rowStatus(t: Translate, row: PenggunaRow): { label: string; chip: string | null } {
  if (row.kind === "invite") return { label: t("pengguna.status.waiting"), chip: PENGGUNA.statusActive };
  if (!row.active) return { label: t("pengguna.status.inactive"), chip: null };
  if (row.locked) return { label: t("pengguna.status.locked"), chip: PENGGUNA.statusLocked };
  return { label: t("pengguna.status.active"), chip: null };
}

/** Letter avatar in an outlined circle (there is no photo in the list). */
export function UserAvatar({ initial, large = false }: { initial: string; large?: boolean }) {
  return (
    <span aria-hidden="true" className={large ? PENGGUNA.avatarLg : PENGGUNA.avatar}>
      {initial}
    </span>
  );
}

interface UserTableProps {
  rows: PenggunaRow[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}

/**
 * Accounts and waiting invites (tablet and desktop): Nama, Peran, Cabang,
 * 2FA, Terakhir masuk, Status. An invite has no 2FA and no sign-in yet.
 * Inactive accounts read grey; the selected row is grey with rounded ends.
 */
export function UserTable({ rows, selectedId, onSelect }: UserTableProps) {
  const { t, lang } = useTranslation();

  return (
    <div className={PENGGUNA.scroller}>
      <table className={PENGGUNA.table} aria-label={t("pengguna.table.label")}>
        <thead>
          <tr>
            <th scope="col" className={cn(PENGGUNA.th, "w-[29%]")}>
              {t("pengguna.table.name")}
            </th>
            <th scope="col" className={cn(PENGGUNA.th, "w-[14%]")}>
              {t("pengguna.table.role")}
            </th>
            <th scope="col" className={cn(PENGGUNA.th, "w-[17%]")}>
              {t("pengguna.table.branch")}
            </th>
            <th scope="col" className={cn(PENGGUNA.th, "w-[8%]")}>
              {t("pengguna.table.two_factor")}
            </th>
            <th scope="col" className={cn(PENGGUNA.th, "w-[18%]")}>
              {t("pengguna.table.last_login")}
            </th>
            <th scope="col" className={cn(PENGGUNA.th, "w-[14%]")}>
              {t("pengguna.table.status")}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => {
            const selected = row.id === selectedId;
            const inactive = row.kind === "user" && !row.active;
            const cell = cn(PENGGUNA.td, selected && PENGGUNA.cellSelected, inactive && PENGGUNA.muted);
            const status = rowStatus(t, row);
            const lastLogin = row.kind === "user" && row.lastLoginAt ? formatHistoryTime(row.lastLoginAt, lang) : null;
            return (
              <tr
                key={row.id}
                onClick={() => onSelect(row.id)}
                className={cn(!selected && PENGGUNA.row, index === rows.length - 1 && PENGGUNA.lastRow)}
              >
                <th scope="row" className={cn(cell, "font-normal")}>
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      onSelect(row.id);
                    }}
                    aria-current={selected ? "true" : undefined}
                    aria-label={t("pengguna.row.open", { name: row.name })}
                    className={PENGGUNA.rowButton}
                  >
                    <UserAvatar initial={row.initial} />
                    <span className="min-w-0">
                      <span className={PENGGUNA.name}>{row.name}</span>
                      {row.kind === "user" ? (
                        <span className={PENGGUNA.username}>@{row.username}</span>
                      ) : (
                        <span className={PENGGUNA.inviteNote}>{t("pengguna.invite.no_account")}</span>
                      )}
                    </span>
                  </button>
                </th>
                <td className={cell}>{roleLabel(t, row.role)}</td>
                <td className={cell}>{branchLabel(t, row.branch)}</td>
                <td className={cell}>
                  {row.kind === "user" && row.twoFactor ? (
                    t("pengguna.two_factor.on")
                  ) : (
                    <>
                      <span aria-hidden="true" className={PENGGUNA.noValue}>
                        —
                      </span>
                      <span className="sr-only">{t("pengguna.two_factor.off")}</span>
                    </>
                  )}
                </td>
                <td className={cn(cell, "tabular-nums")}>
                  {lastLogin ?? (
                    <>
                      <span aria-hidden="true" className={PENGGUNA.noValue}>
                        —
                      </span>
                      <span className="sr-only">{t("pengguna.last_login.never")}</span>
                    </>
                  )}
                </td>
                <td className={cn(cell, !inactive && "text-text-strong")}>
                  {status.chip ? (
                    <span className={cn(PENGGUNA.statusTag, status.chip)}>{status.label}</span>
                  ) : (
                    status.label
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
