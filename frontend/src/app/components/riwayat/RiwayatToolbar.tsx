"use client";

import { useRef, useState } from "react";
import { ChevronDown, Search } from "lucide-react";
import { useTranslation } from "@/app/i18n";
import { formatNumber } from "@/app/lib/format";
import { tabKeyTarget } from "@/app/lib/inventaris-view";
import { RIWAYAT } from "@/app/lib/riwayat-ui";
import { RIWAYAT_TABS, type CashierChoice, type RiwayatFilter, type RiwayatTab } from "@/app/lib/riwayat-view";
import { parseDay, SHIFT_RULES, type BranchChoice } from "@/app/lib/shift-kas-view";
import { cn } from "@/app/lib/utils";
import { branchLabel, cashierLabel } from "../shift-kas/shift-text";

interface RiwayatToolbarProps {
  /** id of the results section (`role="tabpanel"`); tab ids are `${panelId}-tab-${tab}`. */
  panelId: string;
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
  onTab: (tab: RiwayatTab) => void;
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
 * search, Cabang, Kasir, and the day. On phones the tabs become one grey pill, and
 * every picker is the device's own.
 */
export function RiwayatToolbar({
  panelId,
  filter,
  counts,
  mine,
  branches,
  cashiers,
  day,
  today,
  narrowed,
  onTab,
  onQuery,
  onBranch,
  onCashier,
  onDay,
  onLeaveShift,
}: RiwayatToolbarProps) {
  const { t } = useTranslation();
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  // What the date field holds while it is not a usable day ("0002-12-18" on
  // the way to 2026, or empty). Leaving the field returns to the day on screen.
  const [dayDraft, setDayDraft] = useState<string | null>(null);
  const tabs = RIWAYAT_TABS.map((id) => ({ id, label: t(`riwayat.tab.${id}`), count: counts?.[id] ?? null }));

  return (
    <>
      <div role="tablist" aria-label={t("riwayat.tabs.label")} className={RIWAYAT.tabs}>
        {tabs.map((tab, index) => {
          const selected = filter.tab === tab.id;
          return (
            <button
              key={tab.id}
              ref={(node) => {
                tabRefs.current[index] = node;
              }}
              type="button"
              role="tab"
              id={`${panelId}-tab-${tab.id}`}
              aria-selected={selected}
              aria-controls={panelId}
              // Roving tabindex: Tab enters the list once; arrows, Home, and End move and select.
              tabIndex={selected ? 0 : -1}
              onClick={() => onTab(tab.id)}
              onKeyDown={(event) => {
                const target = tabKeyTarget(event.key, index, tabs.length);
                if (target == null) return;
                event.preventDefault();
                onTab(tabs[target].id);
                tabRefs.current[target]?.focus();
              }}
              className={cn(RIWAYAT.tab, selected && RIWAYAT.tabActive)}
            >
              {tab.label}{" "}
              {tab.count != null ? (
                <span className={RIWAYAT.tabCount}>{formatNumber(tab.count)}</span>
              ) : null}
            </button>
          );
        })}
      </div>

      <div className={RIWAYAT.filters}>
        <label className={RIWAYAT.tabSelect}>
          <span className="sr-only">{t("riwayat.tabs.label")}</span>
          <select
            id="riwayat-tab-select"
            value={filter.tab}
            onChange={(event) => {
              const next = RIWAYAT_TABS.find((tab) => tab === event.target.value);
              if (next) onTab(next);
            }}
            className={RIWAYAT.select}
          >
            {tabs.map((tab) => (
              <option key={tab.id} value={tab.id}>
                {tab.count == null
                  ? tab.label
                  : t("riwayat.tab_select.option", { label: tab.label, count: formatNumber(tab.count) })}
              </option>
            ))}
          </select>
          <ChevronDown className={RIWAYAT.selectIcon} aria-hidden="true" />
        </label>

        <label className={RIWAYAT.search}>
          <Search className="size-4 shrink-0" aria-hidden="true" />
          <span className="sr-only">{t("riwayat.search.label")}</span>
          <input
            type="search"
            value={filter.query}
            onChange={(event) => onQuery(event.target.value)}
            placeholder={t("riwayat.search.label")}
            enterKeyHint="search"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            className={RIWAYAT.searchInput}
          />
        </label>

        {mine ? null : (
          <>
            <label className={RIWAYAT.selectPill}>
              <span className={RIWAYAT.selectLabel}>{t("riwayat.filter.branch")}</span>
              <select
                id="branch-filter"
                value={filter.storeNbr == null ? ALL : String(filter.storeNbr)}
                onChange={(event) => {
                  const value = event.target.value;
                  onBranch(value === ALL ? null : Number(value));
                }}
                className={RIWAYAT.select}
              >
                <option value={ALL}>{t("riwayat.filter.all")}</option>
                {branches.map((branch) => (
                  <option key={branch.storeNbr} value={String(branch.storeNbr)}>
                    {branchLabel(t, branch)}
                  </option>
                ))}
              </select>
              <ChevronDown className={RIWAYAT.selectIcon} aria-hidden="true" />
            </label>

            <label className={RIWAYAT.selectPill}>
              <span className={RIWAYAT.selectLabel}>{t("riwayat.filter.cashier")}</span>
              <select
                id="cashier-filter"
                value={filter.cashierId ?? ALL}
                onChange={(event) => {
                  const value = event.target.value;
                  onCashier(value === ALL ? null : value);
                }}
                className={RIWAYAT.select}
              >
                <option value={ALL}>{t("riwayat.filter.all")}</option>
                {cashiers.map((cashier) => (
                  <option key={cashier.id} value={cashier.id}>
                    {cashierLabel(t, { cashier: cashier.name })}
                  </option>
                ))}
              </select>
              <ChevronDown className={RIWAYAT.selectIcon} aria-hidden="true" />
            </label>
          </>
        )}

        {onLeaveShift ? (
          <button type="button" onClick={onLeaveShift} className={RIWAYAT.outlineButton}>
            {t("riwayat.shift.leave")}
          </button>
        ) : (
          <>
            <label className={RIWAYAT.datePill}>
              <span className="sr-only">{t("riwayat.filter.day")}</span>
              <input
                type="date"
                value={dayDraft ?? day}
                min={SHIFT_RULES.firstDay}
                max={today}
                onChange={(event) => {
                  const next = parseDay(event.target.value, today);
                  setDayDraft(next ? null : event.target.value);
                  if (next) onDay(next);
                }}
                onBlur={() => setDayDraft(null)}
                className={RIWAYAT.dateInput}
              />
            </label>

            {day !== today ? (
              <button type="button" onClick={() => onDay(today)} className={RIWAYAT.outlineButton}>
                {t("riwayat.filter.today")}
              </button>
            ) : null}
          </>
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
