"use client";

import { useState } from "react";
import { Button } from "@/app/components/ui/button";
import { NativeSelect } from "@/app/components/ui/native-select";
import { SearchInput } from "@/app/components/ui/search-input";
import { TabsList, TabsTrigger } from "@/app/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/app/components/ui/toggle-group";
import { useTranslation } from "@/app/i18n";
import { formatNumber } from "@/app/lib/format";
import type { StockMovementSource } from "@/app/lib/inventory-client";
import { GERAK } from "@/app/lib/pergerakan-ui";
import { visibleTabs, type GerakCounts, type GerakFilter } from "@/app/lib/pergerakan-view";
import { parseDay, SHIFT_RULES } from "@/app/lib/shift-kas-view";

interface GerakToolbarProps {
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
 * (staff or cashier), Cabang, and the day.
 */
export function GerakToolbar({ filter, counts, branches, day, today, onChange, onDay }: GerakToolbarProps) {
  const { t } = useTranslation();
  // What the date field holds while it is not a usable day; leaving it returns to the day on screen.
  const [dayDraft, setDayDraft] = useState<string | null>(null);
  const tabs = visibleTabs(filter.source).map((id) => ({
    id,
    label: t(`gerak.tab.${id}`),
    count: counts?.[id] ?? null,
  }));

  return (
    <>
      {tabs.length > 0 ? (
        <TabsList value={filter.tab} aria-label={t("gerak.tabs.label")}>
          {tabs.map((tab) => (
            <TabsTrigger key={tab.id} value={tab.id}>
              {tab.label}{" "}
              {tab.count != null ? <span className={GERAK.tabCount}>{formatNumber(tab.count)}</span> : null}
            </TabsTrigger>
          ))}
        </TabsList>
      ) : null}

      <div className={GERAK.filters}>
        <SearchInput
          label={t("gerak.search.label")}
          value={filter.query}
          maxLength={100}
          onChange={(event) => onChange({ query: event.target.value })}
          className="md:max-w-60"
        />

        <ToggleGroup
          aria-label={t("gerak.source.label")}
          value={filter.source}
          onValueChange={(source) => onChange({ source, tab: "all" })}
          className="w-full md:w-auto"
        >
          {SOURCES.map((source) => (
            <ToggleGroupItem key={source} value={source}>
              {t(`gerak.source.${source}`)}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>

        {branches.length > 1 ? (
          <NativeSelect
            id="branch-filter"
            label={t("gerak.filter.branch")}
            value={filter.storeNbr == null ? ALL : String(filter.storeNbr)}
            onChange={(event) => onChange({ storeNbr: event.target.value === ALL ? null : Number(event.target.value) })}
          >
            <option value={ALL}>{t("gerak.filter.all")}</option>
            {branches.map((branch) => (
              <option key={branch.store_nbr} value={String(branch.store_nbr)}>
                {branch.name}
              </option>
            ))}
          </NativeSelect>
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
          <Button variant="outline" onClick={() => onDay(today)}>
            {t("gerak.filter.today")}
          </Button>
        ) : null}
      </div>
    </>
  );
}
