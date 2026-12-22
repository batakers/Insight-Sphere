"use client";

import { useTranslation } from "@/app/i18n";
import type { BranchListItem } from "@/app/lib/branch-client";
import { CABANG } from "@/app/lib/cabang-ui";
import { hoursText } from "@/app/lib/cabang-view";
import { formatNumber } from "@/app/lib/format";
import { cn } from "@/app/lib/utils";

interface CabangRowsProps {
  rows: readonly BranchListItem[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}

function StatusTag({ active }: { active: boolean }) {
  const { t } = useTranslation();
  return (
    <span className={cn(CABANG.statusTag, active ? CABANG.statusActive : CABANG.statusInactive)}>
      {t(active ? "cabang.status.active" : "cabang.status.inactive")}
    </span>
  );
}

/** Table from 768 px; the name is the button, the whole row takes the mouse. */
export function CabangTable({ rows, selectedId, onSelect }: CabangRowsProps) {
  const { t, lang } = useTranslation();
  const columns = ["number", "branch", "code", "hours", "staff", "ml", "status"] as const;

  return (
    <div className={CABANG.scroller}>
      <table className={CABANG.table} aria-label={t("cabang.list.label")}>
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column} scope="col" className={CABANG.th}>
                {t(`cabang.table.${column}`)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => {
            const selected = row.id === selectedId;
            const cell = cn(CABANG.td, selected && CABANG.cellSelected, !row.is_active && CABANG.muted);
            const hours = hoursText(row.opening_time, row.closing_time, lang);
            return (
              <tr
                key={row.id}
                onClick={() => onSelect(row.id)}
                className={cn(!selected && CABANG.row, index === rows.length - 1 && CABANG.lastRow)}
              >
                <td className={cn(cell, CABANG.number)}>{row.store_nbr}</td>
                <th scope="row" className={cn(cell, "text-left font-normal")}>
                  <button
                    type="button"
                    aria-current={selected ? "true" : undefined}
                    onClick={(event) => {
                      event.stopPropagation();
                      onSelect(row.id);
                    }}
                    className={CABANG.rowButton}
                  >
                    <span className="min-w-0">
                      <span className={CABANG.name}>{row.name}</span>
                      <span className={CABANG.address}>{row.address}</span>
                    </span>
                  </button>
                </th>
                <td className={cn(cell, CABANG.code)}>{row.branch_code}</td>
                <td className={cn(cell, CABANG.nowrap)}>
                  {hours ?? <span className={CABANG.noValue}>{t("cabang.hours.unset")}</span>}
                </td>
                <td className={cn(cell, "tabular-nums")}>
                  {row.active_user_count == null ? "—" : formatNumber(row.active_user_count)}
                </td>
                <td className={cn(cell, CABANG.nowrap)}>
                  {row.ml_store_nbr == null ? (
                    <span className={CABANG.noValue}>{t("cabang.ml.none_short")}</span>
                  ) : (
                    `#${row.ml_store_nbr}`
                  )}
                </td>
                <td className={cell}>
                  <StatusTag active={row.is_active} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** The same rows as a list on phones. */
export function CabangList({ rows, selectedId, onSelect }: CabangRowsProps) {
  const { t, lang } = useTranslation();
  return (
    <ul aria-label={t("cabang.list.label")} className={CABANG.list}>
      {rows.map((row) => {
        const selected = row.id === selectedId;
        const meta = [
          hoursText(row.opening_time, row.closing_time, lang) ?? t("cabang.hours.unset"),
          row.active_user_count == null ? null : t("cabang.staff", { count: formatNumber(row.active_user_count) }),
        ].filter(Boolean);
        return (
          <li key={row.id} className="last:[&>button]:border-b-0">
            <button
              type="button"
              onClick={() => onSelect(row.id)}
              aria-current={selected ? "true" : undefined}
              className={cn(CABANG.listItem, selected && CABANG.listItemSelected)}
            >
              <span className={cn(CABANG.listText, !row.is_active && CABANG.muted)}>
                <span className={CABANG.name}>
                  {row.store_nbr}. {row.name}
                </span>
                <span className={CABANG.address}>{row.address}</span>
                <span className={CABANG.listMeta}>{meta.join(" · ")}</span>
              </span>
              <StatusTag active={row.is_active} />
            </button>
          </li>
        );
      })}
    </ul>
  );
}
