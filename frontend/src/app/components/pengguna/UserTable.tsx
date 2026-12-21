"use client";

import { useTranslation } from "@/app/i18n";
import { PENGGUNA } from "@/app/lib/pengguna-ui";
import type { BranchCell, UserRow } from "@/app/lib/pengguna-view";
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

/** Letter avatar in an outlined circle (there is no photo in the list). */
export function UserAvatar({ initial, large = false }: { initial: string; large?: boolean }) {
  return (
    <span aria-hidden="true" className={large ? PENGGUNA.avatarLg : PENGGUNA.avatar}>
      {initial}
    </span>
  );
}

interface UserTableProps {
  rows: UserRow[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}

/**
 * Accounts table (tablet and desktop): Nama, Peran, Cabang, 2FA, Status.
 * "Terakhir masuk" waits for the users API (see the note on top of the page).
 * Inactive accounts read grey; the selected row is grey with rounded ends.
 */
export function UserTable({ rows, selectedId, onSelect }: UserTableProps) {
  const { t } = useTranslation();

  return (
    <div className={PENGGUNA.scroller}>
      <table className={PENGGUNA.table} aria-label={t("pengguna.table.label")}>
        <thead>
          <tr>
            <th scope="col" className={cn(PENGGUNA.th, "w-[34%]")}>
              {t("pengguna.table.name")}
            </th>
            <th scope="col" className={cn(PENGGUNA.th, "w-[17%]")}>
              {t("pengguna.table.role")}
            </th>
            <th scope="col" className={cn(PENGGUNA.th, "w-[21%]")}>
              {t("pengguna.table.branch")}
            </th>
            <th scope="col" className={cn(PENGGUNA.th, "w-[10%]")}>
              {t("pengguna.table.two_factor")}
            </th>
            <th scope="col" className={cn(PENGGUNA.th, "w-[18%]")}>
              {t("pengguna.table.status")}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => {
            const selected = row.id === selectedId;
            const cell = cn(PENGGUNA.td, selected && PENGGUNA.cellSelected, !row.active && PENGGUNA.muted);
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
                      <span className={PENGGUNA.username}>@{row.username}</span>
                    </span>
                  </button>
                </th>
                <td className={cell}>{roleLabel(t, row.role)}</td>
                <td className={cell}>{branchLabel(t, row.branch)}</td>
                <td className={cell}>
                  {row.twoFactor ? (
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
                <td className={cn(cell, row.active && "text-text-strong")}>
                  {row.active ? t("pengguna.status.active") : t("pengguna.status.inactive")}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
