"use client";

import { NativeSelect } from "@/app/components/ui/native-select";
import { SearchInput } from "@/app/components/ui/search-input";
import { TabsList, TabsTrigger } from "@/app/components/ui/tabs";
import { useTranslation } from "@/app/i18n";
import { formatNumber } from "@/app/lib/format";
import { SHIFT_KAS } from "@/app/lib/shift-kas-ui";
import { SHIFT_TABS, type BranchChoice, type ShiftFilter, type ShiftTab } from "@/app/lib/shift-kas-view";
import { DayPicker } from "../DayPicker";
import { branchLabel } from "./shift-text";

interface ShiftToolbarProps {
  filter: ShiftFilter;
  /** null while the shifts of this day are not here yet: no zeros. */
  counts: Record<ShiftTab, number> | null;
  branches: BranchChoice[];
  day: string;
  today: string;
  /** False for a cashier: every row is their own, so there is no name to look for. */
  searchable: boolean;
  /** "3 dari 12" while search or Cabang narrows the list; null otherwise. */
  narrowed: { shown: number; total: number } | null;
  onQuery: (query: string) => void;
  onBranch: (storeNbr: number | null) => void;
  onDay: (day: string) => void;
}

const ALL = "__all__";

/**
 * Tabs with counts (Semua, Buka, Ditutup, Ada selisih), then one filter row:
 * search, Cabang, and the day.
 */
export function ShiftToolbar({
  filter,
  counts,
  branches,
  day,
  today,
  searchable,
  narrowed,
  onQuery,
  onBranch,
  onDay,
}: ShiftToolbarProps) {
  const { t } = useTranslation();
  const tabs = SHIFT_TABS.map((id) => ({ id, label: t(`shiftkas.tab.${id}`), count: counts?.[id] ?? null }));

  return (
    <>
      <TabsList value={filter.tab} aria-label={t("shiftkas.tabs.label")}>
        {tabs.map((tab) => {
          const bad = tab.id === "difference" && (tab.count ?? 0) > 0;
          return (
            <TabsTrigger key={tab.id} value={tab.id}>
              {tab.label}{" "}
              {tab.count != null ? (
                <span className={bad ? SHIFT_KAS.tabCountBad : SHIFT_KAS.tabCount}>{formatNumber(tab.count)}</span>
              ) : null}
            </TabsTrigger>
          );
        })}
      </TabsList>

      <div className={SHIFT_KAS.filters}>
        {searchable ? (
          <SearchInput
            label={t("shiftkas.search.label")}
            value={filter.query}
            onChange={(event) => onQuery(event.target.value)}
            className="md:max-w-60"
          />
        ) : null}

        {branches.length > 1 || filter.storeNbr != null ? (
          <NativeSelect
            id="branch-filter"
            label={t("shiftkas.filter.branch")}
            value={filter.storeNbr == null ? ALL : String(filter.storeNbr)}
            onChange={(event) => onBranch(event.target.value === ALL ? null : Number(event.target.value))}
          >
            <option value={ALL}>{t("shiftkas.filter.all")}</option>
            {branches.map((branch) => (
              <option key={branch.storeNbr} value={String(branch.storeNbr)}>
                {branchLabel(t, branch)}
              </option>
            ))}
          </NativeSelect>
        ) : null}

        <DayPicker day={day} today={today} onDay={onDay} />

        {narrowed ? (
          <span className={SHIFT_KAS.filterCount}>
            {t("shiftkas.filter.count", { shown: formatNumber(narrowed.shown), total: formatNumber(narrowed.total) })}
          </span>
        ) : null}
      </div>
    </>
  );
}
