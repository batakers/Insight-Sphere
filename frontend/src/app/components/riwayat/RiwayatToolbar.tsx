"use client";

import { Button } from "@/app/components/ui/button";
import { NativeSelect } from "@/app/components/ui/native-select";
import { SearchInput } from "@/app/components/ui/search-input";
import { TabsList, TabsTrigger } from "@/app/components/ui/tabs";
import { useTranslation } from "@/app/i18n";
import { formatNumber } from "@/app/lib/format";
import { RIWAYAT } from "@/app/lib/riwayat-ui";
import { RIWAYAT_TABS, type CashierChoice, type RiwayatFilter, type RiwayatTab } from "@/app/lib/riwayat-view";
import { type BranchChoice } from "@/app/lib/shift-kas-view";
import { DayPicker } from "../DayPicker";
import { branchLabel, cashierLabel } from "../shift-kas/shift-text";

interface RiwayatToolbarProps {
  filter: RiwayatFilter;
  /** null while the sales of this day are not here yet: no zeros. */
  counts: Record<RiwayatTab, number> | null;
  /** The signed-in cashier's own sales: Cabang and Kasir have nothing to choose. */
  mine: boolean;
  branches: BranchChoice[];
  cashiers: CashierChoice[];
  day: string;
  today: string;
  /** "3 dari 12" while search, Cabang, or Kasir narrows the list; null otherwise. */
  narrowed: { shown: number; total: number } | null;
  onQuery: (query: string) => void;
  onBranch: (storeNbr: number | null) => void;
  onCashier: (cashierId: string | null) => void;
  onDay: (day: string) => void;
  /** One shift is on screen instead of a day: this goes back to the day list. */
  onLeaveShift: (() => void) | null;
}

const ALL = "__all__";

/**
 * Tabs with counts (Semua, Tunai, QRIS, Dengan diskon), then one filter row:
 * search, Cabang, Kasir, and the day.
 */
export function RiwayatToolbar({
  filter,
  counts,
  mine,
  branches,
  cashiers,
  day,
  today,
  narrowed,
  onQuery,
  onBranch,
  onCashier,
  onDay,
  onLeaveShift,
}: RiwayatToolbarProps) {
  const { t } = useTranslation();
  const tabs = RIWAYAT_TABS.map((id) => ({ id, label: t(`riwayat.tab.${id}`), count: counts?.[id] ?? null }));

  return (
    <>
      <TabsList value={filter.tab} aria-label={t("riwayat.tabs.label")}>
        {tabs.map((tab) => (
          <TabsTrigger key={tab.id} value={tab.id}>
            {tab.label}{" "}
            {tab.count != null ? <span className={RIWAYAT.tabCount}>{formatNumber(tab.count)}</span> : null}
          </TabsTrigger>
        ))}
      </TabsList>

      <div className={RIWAYAT.filters}>
        <SearchInput
          label={t("riwayat.search.label")}
          value={filter.query}
          onChange={(event) => onQuery(event.target.value)}
          className="md:max-w-60"
        />

        {mine ? null : (
          <>
            <NativeSelect
              id="branch-filter"
              label={t("riwayat.filter.branch")}
              value={filter.storeNbr == null ? ALL : String(filter.storeNbr)}
              onChange={(event) => onBranch(event.target.value === ALL ? null : Number(event.target.value))}
            >
              <option value={ALL}>{t("riwayat.filter.all")}</option>
              {branches.map((branch) => (
                <option key={branch.storeNbr} value={String(branch.storeNbr)}>
                  {branchLabel(t, branch)}
                </option>
              ))}
            </NativeSelect>
            <NativeSelect
              id="cashier-filter"
              label={t("riwayat.filter.cashier")}
              value={filter.cashierId ?? ALL}
              onChange={(event) => onCashier(event.target.value === ALL ? null : event.target.value)}
            >
              <option value={ALL}>{t("riwayat.filter.all")}</option>
              {cashiers.map((cashier) => (
                <option key={cashier.id} value={cashier.id}>
                  {cashierLabel(t, { cashier: cashier.name })}
                </option>
              ))}
            </NativeSelect>
          </>
        )}

        {onLeaveShift ? (
          <Button variant="outline" onClick={onLeaveShift}>
            {t("riwayat.shift.leave")}
          </Button>
        ) : (
          <DayPicker day={day} today={today} onDay={onDay} />
        )}

        {narrowed ? (
          <span className={RIWAYAT.filterCount}>
            {t("riwayat.filter.count", { shown: formatNumber(narrowed.shown), total: formatNumber(narrowed.total) })}
          </span>
        ) : null}
      </div>
    </>
  );
}
