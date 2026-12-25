"use client";

import { RevealRow } from "@/app/components/motion/Reveal";
import { Badge } from "@/app/components/ui/badge";
import { DataTable, type DataColumn, type SortedHeader } from "@/app/components/ui/data-table";
import { Item, ItemContent, ItemDescription, ItemTitle } from "@/app/components/ui/item";
import { useTranslation } from "@/app/i18n";
import type { BranchListItem } from "@/app/lib/branch-client";
import { CABANG } from "@/app/lib/cabang-ui";
import { hoursText } from "@/app/lib/cabang-view";
import { formatNumber } from "@/app/lib/format";

interface CabangRowsProps {
  rows: BranchListItem[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}

function StatusTag({ active }: { active: boolean }) {
  const { t } = useTranslation();
  return (
    <Badge variant={active ? "muted" : "outline"}>{t(active ? "cabang.status.active" : "cabang.status.inactive")}</Badge>
  );
}

const isClosed = (row: BranchListItem) => !row.is_active;

export function useBranchColumns(): DataColumn<BranchListItem>[] {
  const { t, lang } = useTranslation();
  const hours = (row: BranchListItem) => hoursText(row.opening_time, row.closing_time, lang);
  return [
    {
      id: "number",
      title: t("cabang.table.number"),
      sortBy: (row) => row.store_nbr,
      className: "w-12 text-text-secondary tabular-nums",
      cell: (row) => row.store_nbr,
    },
    {
      id: "branch",
      title: t("cabang.table.branch"),
      sortBy: (row) => row.name,
      cell: (row) => (
        <span className="min-w-0">
          <span className={CABANG.name}>{row.name}</span>
          <span className={CABANG.address}>{row.address}</span>
        </span>
      ),
    },
    {
      id: "code",
      title: t("cabang.table.code"),
      sortBy: (row) => row.branch_code,
      cell: (row) => <span className={CABANG.code}>{row.branch_code}</span>,
    },
    {
      id: "hours",
      title: t("cabang.table.hours"),
      sortBy: (row) => hours(row) ?? undefined,
      className: CABANG.nowrap,
      cell: (row) => hours(row) ?? <span className={CABANG.noValue}>{t("cabang.hours.unset")}</span>,
    },
    {
      id: "staff",
      title: t("cabang.table.staff"),
      numeric: true,
      sortBy: (row) => row.active_user_count ?? undefined,
      cell: (row) => (row.active_user_count == null ? "—" : formatNumber(row.active_user_count)),
    },
    {
      id: "ml",
      title: t("cabang.table.ml"),
      sortBy: (row) => row.ml_store_nbr ?? undefined,
      className: "pl-5 whitespace-nowrap tabular-nums",
      cell: (row) =>
        row.ml_store_nbr == null ? (
          <span className={CABANG.noValue}>{t("cabang.ml.none_short")}</span>
        ) : (
          `#${row.ml_store_nbr}`
        ),
    },
    {
      id: "status",
      title: t("cabang.table.status"),
      sortBy: (row) => t(row.is_active ? "cabang.status.active" : "cabang.status.inactive"),
      cell: (row) => <StatusTag active={row.is_active} />,
    },
  ];
}

/** Table from 768 px; the name is the button, the whole row takes the mouse. */
export function CabangTable({ headers, rows, selectedId, onSelect }: CabangRowsProps & { headers: SortedHeader<BranchListItem>[] }) {
  const { t } = useTranslation();
  return (
    <DataTable
      tall
      label={t("cabang.list.label")}
      headers={headers}
      rows={rows}
      rowKey={(row) => row.id}
      openColumn="branch"
      quiet={isClosed}
      selectedKey={selectedId}
      onSelect={onSelect}
      className="min-w-150"
    />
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
          <RevealRow key={row.id} className="last:[&>button]:border-b-0">
            <Item asChild>
              <button type="button" onClick={() => onSelect(row.id)} aria-current={selected ? "true" : undefined}>
                <ItemContent className={row.is_active ? undefined : CABANG.muted}>
                  <ItemTitle className="leading-tight">
                    {row.store_nbr}. {row.name}
                  </ItemTitle>
                  <ItemDescription className="max-w-72 truncate">{row.address}</ItemDescription>
                  <ItemDescription className="truncate">{meta.join(" · ")}</ItemDescription>
                </ItemContent>
                <StatusTag active={row.is_active} />
              </button>
            </Item>
          </RevealRow>
        );
      })}
    </ul>
  );
}
