"use client";

import { useRef, useState } from "react";
import { ChevronDown, Search } from "lucide-react";
import { useTranslation } from "@/app/i18n";
import { formatNumber } from "@/app/lib/format";
import { tabKeyTarget } from "@/app/lib/inventaris-view";
import type { StockMovementSource } from "@/app/lib/inventory-client";
import { GERAK } from "@/app/lib/pergerakan-ui";
import { visibleTabs, type GerakCounts, type GerakFilter, type GerakTab } from "@/app/lib/pergerakan-view";
import { parseDay, SHIFT_RULES } from "@/app/lib/shift-kas-view";
import { cn } from "@/app/lib/utils";

interface GerakToolbarProps {
  /** id of the results section; tab ids are `${panelId}-tab-${tab}`. */
  panelId: string;
  filter: GerakFilter;
  /** null while the records are not here yet: no zeros. */
  counts: GerakCounts | null;
  /** Active branches; empty for a stock manager, who only has their own. */
  branches: { store_nbr: number; name: string }[];
  day: string;
  today: string;
  onChange: (patch: Partial<GerakFilter>) => void;
  onDay: (day: string) => void;
}

const ALL = "__all__";
const SOURCES: readonly StockMovementSource[] = ["staff", "cashier"];

/**
 * Tabs with counts per type, then one filter row: search, who recorded it
 * (staff or cashier), Cabang, and the day. On phones the tabs become one grey pill.
 */
export function GerakToolbar({ panelId, filter, counts, branches, day, today, onChange, onDay }: GerakToolbarProps) {
  const { t } = useTranslation();
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  // What the date field holds while it is not a usable day; leaving it returns to the day on screen.
  const [dayDraft, setDayDraft] = useState<string | null>(null);
  const tabs = visibleTabs(filter.source, counts, filter.tab).map((id) => ({
    id,
    label: t(`gerak.tab.${id}`),
    count: counts?.[id] ?? null,
  }));
  const showTab = (tab: GerakTab) => onChange({ tab });

  return (
    <>
      {tabs.length > 0 ? (
        <div role="tablist" aria-label={t("gerak.tabs.label")} className={GERAK.tabs}>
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
                onClick={() => showTab(tab.id)}
                onKeyDown={(event) => {
                  const target = tabKeyTarget(event.key, index, tabs.length);
                  if (target == null) return;
                  event.preventDefault();
                  showTab(tabs[target].id);
                  tabRefs.current[target]?.focus();
                }}
                className={cn(GERAK.tab, selected && GERAK.tabActive)}
              >
                {tab.label}{" "}
                {tab.count != null ? <span className={GERAK.tabCount}>{formatNumber(tab.count)}</span> : null}
              </button>
            );
          })}
        </div>
      ) : null}

      <div className={GERAK.filters}>
        {tabs.length > 0 ? (
          <label className={GERAK.tabSelect}>
            <span className="sr-only">{t("gerak.tabs.label")}</span>
            <select
              id="gerak-tab-select"
              value={filter.tab}
              onChange={(event) => {
                const next = tabs.find((tab) => tab.id === event.target.value);
                if (next) showTab(next.id);
              }}
              className={GERAK.select}
            >
              {tabs.map((tab) => (
                <option key={tab.id} value={tab.id}>
                  {tab.count == null
                    ? tab.label
                    : t("gerak.tab_select.option", { label: tab.label, count: formatNumber(tab.count) })}
                </option>
              ))}
            </select>
            <ChevronDown className={GERAK.selectIcon} aria-hidden="true" />
          </label>
        ) : null}

        <label className={GERAK.search}>
          <Search className="size-4 shrink-0" aria-hidden="true" />
          <span className="sr-only">{t("gerak.search.label")}</span>
          <input
            type="search"
            value={filter.query}
            maxLength={100}
            onChange={(event) => onChange({ query: event.target.value })}
            placeholder={t("gerak.search.label")}
            enterKeyHint="search"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            className={GERAK.searchInput}
          />
        </label>

        <div role="group" aria-label={t("gerak.source.label")} className={GERAK.segment}>
          {SOURCES.map((source) => (
            <button
              key={source}
              type="button"
              aria-pressed={filter.source === source}
              onClick={() => onChange({ source, tab: "all" })}
              className={cn(GERAK.segmentButton, filter.source === source && GERAK.segmentActive)}
            >
              {t(`gerak.source.${source}`)}
            </button>
          ))}
        </div>

        {branches.length > 1 ? (
          <label className={GERAK.selectPill}>
            <span className={GERAK.selectLabel}>{t("gerak.filter.branch")}</span>
            <select
              id="branch-filter"
              value={filter.storeNbr == null ? ALL : String(filter.storeNbr)}
              onChange={(event) => {
                const value = event.target.value;
                onChange({ storeNbr: value === ALL ? null : Number(value) });
              }}
              className={GERAK.select}
            >
              <option value={ALL}>{t("gerak.filter.all")}</option>
              {branches.map((branch) => (
                <option key={branch.store_nbr} value={String(branch.store_nbr)}>
                  {branch.name}
                </option>
              ))}
            </select>
            <ChevronDown className={GERAK.selectIcon} aria-hidden="true" />
          </label>
        ) : null}

        <label className={GERAK.datePill}>
          <span className="sr-only">{t("gerak.filter.day")}</span>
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
            className={GERAK.dateInput}
          />
        </label>

        {day !== today ? (
          <button type="button" onClick={() => onDay(today)} className={GERAK.outlineButton}>
            {t("gerak.filter.today")}
          </button>
        ) : null}
      </div>
    </>
  );
}
