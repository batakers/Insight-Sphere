"use client";

import { useRef, useState } from "react";
import { ChevronDown, Search } from "lucide-react";
import { useTranslation } from "@/app/i18n";
import { formatNumber } from "@/app/lib/format";
import { tabKeyTarget } from "@/app/lib/inventaris-view";
import { SHIFT_KAS } from "@/app/lib/shift-kas-ui";
import {
  parseDay,
  SHIFT_RULES,
  SHIFT_TABS,
  type BranchChoice,
  type ShiftFilter,
  type ShiftTab,
} from "@/app/lib/shift-kas-view";
import { cn } from "@/app/lib/utils";
import { branchLabel } from "./shift-text";

interface ShiftToolbarProps {
  /** id of the results section (`role="tabpanel"`); tab ids are `${panelId}-tab-${tab}`. */
  panelId: string;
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
  onTab: (tab: ShiftTab) => void;
  onQuery: (query: string) => void;
  onBranch: (storeNbr: number | null) => void;
  onDay: (day: string) => void;
}

const ALL = "__all__";

/**
 * Tabs with counts (Semua, Buka, Ditutup, Ada selisih), then one filter row:
 * search, Cabang, and the day. On phones the tabs become one grey pill, and
 * every picker is the device's own.
 */
export function ShiftToolbar({
  panelId,
  filter,
  counts,
  branches,
  day,
  today,
  searchable,
  narrowed,
  onTab,
  onQuery,
  onBranch,
  onDay,
}: ShiftToolbarProps) {
  const { t } = useTranslation();
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  // What the date field holds while it is not a usable day ("0002-12-18" on
  // the way to 2026, or empty). Leaving the field returns to the day on screen.
  const [dayDraft, setDayDraft] = useState<string | null>(null);
  const tabs = SHIFT_TABS.map((id) => ({ id, label: t(`shiftkas.tab.${id}`), count: counts?.[id] ?? null }));

  return (
    <>
      <div role="tablist" aria-label={t("shiftkas.tabs.label")} className={SHIFT_KAS.tabs}>
        {tabs.map((tab, index) => {
          const selected = filter.tab === tab.id;
          const bad = tab.id === "difference" && (tab.count ?? 0) > 0;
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
              className={cn(SHIFT_KAS.tab, selected && SHIFT_KAS.tabActive)}
            >
              {tab.label}{" "}
              {tab.count != null ? (
                <span className={bad ? SHIFT_KAS.tabCountBad : SHIFT_KAS.tabCount}>{formatNumber(tab.count)}</span>
              ) : null}
            </button>
          );
        })}
      </div>

      <div className={SHIFT_KAS.filters}>
        <label className={SHIFT_KAS.tabSelect}>
          <span className="sr-only">{t("shiftkas.tabs.label")}</span>
          <select
            id="shift-tab-select"
            value={filter.tab}
            onChange={(event) => {
              const next = SHIFT_TABS.find((tab) => tab === event.target.value);
              if (next) onTab(next);
            }}
            className={SHIFT_KAS.select}
          >
            {tabs.map((tab) => (
              <option key={tab.id} value={tab.id}>
                {tab.count == null
                  ? tab.label
                  : t("shiftkas.tab_select.option", { label: tab.label, count: formatNumber(tab.count) })}
              </option>
            ))}
          </select>
          <ChevronDown className={SHIFT_KAS.selectIcon} aria-hidden="true" />
        </label>

        {searchable ? (
          <label className={SHIFT_KAS.search}>
            <Search className="size-4 shrink-0" aria-hidden="true" />
            <span className="sr-only">{t("shiftkas.search.label")}</span>
            <input
              type="search"
              value={filter.query}
              onChange={(event) => onQuery(event.target.value)}
              placeholder={t("shiftkas.search.label")}
              enterKeyHint="search"
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              className={SHIFT_KAS.searchInput}
            />
          </label>
        ) : null}

        {branches.length > 1 || filter.storeNbr != null ? (
          <label className={SHIFT_KAS.selectPill}>
            <span className={SHIFT_KAS.selectLabel}>{t("shiftkas.filter.branch")}</span>
            <select
              id="branch-filter"
              value={filter.storeNbr == null ? ALL : String(filter.storeNbr)}
              onChange={(event) => {
                const value = event.target.value;
                onBranch(value === ALL ? null : Number(value));
              }}
              className={SHIFT_KAS.select}
            >
              <option value={ALL}>{t("shiftkas.filter.all")}</option>
              {branches.map((branch) => (
                <option key={branch.storeNbr} value={String(branch.storeNbr)}>
                  {branchLabel(t, branch)}
                </option>
              ))}
            </select>
            <ChevronDown className={SHIFT_KAS.selectIcon} aria-hidden="true" />
          </label>
        ) : null}

        <label className={SHIFT_KAS.datePill}>
          <span className="sr-only">{t("shiftkas.filter.day")}</span>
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
            className={SHIFT_KAS.dateInput}
          />
        </label>

        {day !== today ? (
          <button type="button" onClick={() => onDay(today)} className={SHIFT_KAS.outlineButton}>
            {t("shiftkas.filter.today")}
          </button>
        ) : null}

        {narrowed ? (
          <span className={SHIFT_KAS.filterCount}>
            {t("shiftkas.filter.count", { shown: formatNumber(narrowed.shown), total: formatNumber(narrowed.total) })}
          </span>
        ) : null}
      </div>
    </>
  );
}
