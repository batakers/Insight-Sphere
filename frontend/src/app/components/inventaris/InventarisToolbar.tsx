"use client";

import { useRef } from "react";
import Link from "next/link";
import { ChevronDown, Search } from "lucide-react";
import { useTranslation } from "@/app/i18n";
import { formatNumber } from "@/app/lib/format";
import { CELL_PILL, INVENTARIS, LEGEND_SWATCH } from "@/app/lib/inventaris-ui";
import {
  cellMark,
  PROBLEM_STATES,
  tabKeyTarget,
  type InventarisFilter,
  type InventarisSort,
  type InventarisTab,
  type InventarisView,
} from "@/app/lib/inventaris-view";
import { cn } from "@/app/lib/utils";

interface InventarisToolbarProps {
  /** id of the results section (`role="tabpanel"`); tab ids are `${panelId}-tab-${tab}`. */
  panelId: string;
  filter: InventarisFilter;
  counts: InventarisView["counts"];
  categories: string[];
  onTab: (tab: InventarisTab) => void;
  onQuery: (query: string) => void;
  onCategory: (category: string | null) => void;
  onSort: (sort: InventarisSort) => void;
}

const ALL_CATEGORIES = "__all__";

/**
 * Tabs with counts, then one filter row: search, Kategori, Urut, and the colour
 * key (SPEC 4.11). Layanan is a link beside the tabs: services have no stock,
 * so they have their own list.
 */
export function InventarisToolbar({ panelId, filter, counts, categories, onTab, onQuery, onCategory, onSort }: InventarisToolbarProps) {
  const { t } = useTranslation();
  const tabs: { id: InventarisTab; label: string; count: number }[] = [
    { id: "all", label: t("inventaris.tab.all"), count: counts.products },
    { id: "restock", label: t("inventaris.tab.restock"), count: counts.needsRestock },
  ];
  const legendCounts = { habis: counts.habis, kritis: counts.kritis, pesan_ulang: counts.pesanUlang };
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  return (
    <>
      <div className={INVENTARIS.tabs}>
        <div role="tablist" aria-label={t("inventaris.tabs.label")} className={INVENTARIS.tabList}>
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
                className={cn(INVENTARIS.tab, selected && INVENTARIS.tabActive)}
              >
                {tab.label} <span className={INVENTARIS.tabCount}>{formatNumber(tab.count)}</span>
              </button>
            );
          })}
        </div>
        <Link href="/inventaris/layanan" className={INVENTARIS.tab}>
          {t("layanan.title")}
        </Link>
      </div>

      <div className={INVENTARIS.filters}>
        <label className={INVENTARIS.search}>
          <Search className="size-4 shrink-0" aria-hidden="true" />
          <span className="sr-only">{t("inventaris.search.label")}</span>
          <input
            type="search"
            value={filter.query}
            onChange={(event) => onQuery(event.target.value)}
            placeholder={t("inventaris.search.label")}
            enterKeyHint="search"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            className={INVENTARIS.searchInput}
          />
        </label>

        <label className={INVENTARIS.selectPill}>
          <span className={INVENTARIS.selectLabel}>{t("inventaris.filter.category")}</span>
          <select
            value={filter.category ?? ALL_CATEGORIES}
            onChange={(event) => onCategory(event.target.value === ALL_CATEGORIES ? null : event.target.value)}
            className={INVENTARIS.select}
          >
            <option value={ALL_CATEGORIES}>{t("inventaris.filter.category_all")}</option>
            {categories.map((category) => (
              <option key={category} value={category}>
                {category}
              </option>
            ))}
          </select>
          <ChevronDown className={INVENTARIS.selectIcon} aria-hidden="true" />
        </label>

        <label className={INVENTARIS.selectPill}>
          <span className={INVENTARIS.selectLabel}>{t("inventaris.filter.sort")}</span>
          <select
            value={filter.sort}
            onChange={(event) => onSort(event.target.value === "name" ? "name" : "critical")}
            className={INVENTARIS.select}
          >
            <option value="critical">{t("inventaris.sort.critical")}</option>
            <option value="name">{t("inventaris.sort.name")}</option>
          </select>
          <ChevronDown className={INVENTARIS.selectIcon} aria-hidden="true" />
        </label>

        <ul aria-label={t("inventaris.legend.label")} className={INVENTARIS.legend}>
          {PROBLEM_STATES.map((state) => (
            <li key={state} className={INVENTARIS.legendItem} title={t(`inventaris.legend.tip.${state}`)}>
              <span aria-hidden="true" className={cn(LEGEND_SWATCH, CELL_PILL[state])}>
                {cellMark(state)}
              </span>
              {t(`inventaris.legend.${state}`)}
              <span className="font-medium text-text-primary">{formatNumber(legendCounts[state])}</span>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
